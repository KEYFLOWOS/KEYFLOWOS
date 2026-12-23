"""CL-ONET-20261222-D301-r6: HOLD repair of D301-r5 after the LC-D36 delta re-checks (both keys HOLD; no earlier REJECT
control accepted; both accept the two newly blocked A3 controls as intended; sonnet accepts vehicle class / crew size as a
declared minor): REVIEW-D301-r5-reviewer-opus-delta.json + CONTROLS-D301-r5-opus-delta.json (16 controls) and
REVIEW-D301-r5-reviewer-sonnet-delta.json + PROBES-D301-r5-sonnet-delta.json (11 probes, carrying no expect: the expectation of
each is written in PROBE_EXPECT). The same reviewers re-check this delta. This file is authoring/batch_d301r5.py with the r6
edits in place; engine kwm-engine-v2.18 (unchanged). Every delta control is carried into the payload verbatim as N-R6-<id> /
R6-<id> (reviewer_controls(); the r4 controls stay N-R5-/R5-), plus N-R6-SWEEP negatives. CS 33 ops, DP 26 ops (+DP26).

r6 repairs (finding -> fix)
 1 (both keys; OPUS-D5-DP-02, sonnet regression) DP12 reset the per-lead parts count and recorded a replaced lead even when the
     lead kept the work on a new vehicle -> the engine has no conditional post, so the same-lead vehicle swap is its own op:
     DP26 sends the scheduled lead on with another vehicle (same disruption/emergency precondition, cancellation, emergency,
     refusal, absence, unavailability, vehicle-down, hazard and replaced-lead checks as DP12) and keeps issue.current, records
     nothing as replaced and sets no lead to stand down; DP12 now only reassigns to ANOTHER lead ($crewId != sched.crewId) and is
     the only op that moves the parts count to issue.carried and records the replaced lead. KL-DP-MONEY rewritten to match.
     Fixtures that call DP12 with the scheduled lead are replayed with that event as DP26 (same_lead_swap(); said in the report).
 2 (moderate regression) a stand-down of the REPLACED lead made a late cancellation refuse the current lead's job sheet -> the
     stand-down state is per lead: DP19 opens relay.afterCancel, every DP08 after a cancellation is a stand-down and appends its
     lead; DP14 is refused only when the reporting lead itself is in relay.afterCancel; a CANCELLED close needs the lead on the
     work in it (and any replaced lead stood down).
 3 (minor) a stand-down with no cancellation reached the lead on the work after a vehicle swap -> DP08: a stand-down to the lead
     on the work only with a customer cancellation; with no cancellation only to the lead a reassignment replaced, never the lead
     on the work (DP26 never sets one).
 4 (minor) garbled KL sentences -> every KL of both records read end to end; KL-CS-CORE, -MONEY, -EMERGENCY, -STAFFING and
     KL-DP-CORE, -EMERGENCY, -MONEY, -HELD, -CANCEL, -REFUSAL rewritten as whole sentences (kl_set at the end of each record);
     the emergency guard notes name exactly the steps they stop (DP: DP06, DP07, DP12, DP26, DP17, COMPLETED close; CS: CS20,
     RESOLVED close).
 Replay: scripts/replay_all.py -> REPLAY-ALL-on-D301-r6.json (A1-A3, both r4 reviewer sets, both r5 delta sets).

--- r5 header ---
CL-ONET-20261222-D301-r5: HOLD repair of D301-r4 after LC-D36 review round 1 (both keys HOLD, all minor, no regressions,
breadth PASS for both codes): reviews/LC-D36/REVIEW-D301-r4-reviewer-opus.json (+ CONTROLS-D301-r4-opus.json, 22 controls) and
REVIEW-D301-r4-reviewer-sonnet.json (+ CONTROLS-D301-r4-sonnet.json, 21 controls). The same reviewers re-check only this delta
(LC-D47/D50). This file is authoring/batch_d301r4.py with the r5 edits in place; engine kwm-engine-v2.18 (unchanged). Every
reviewer control is carried into the payload verbatim (reviewer_controls(): REJECT controls as N-R5-<id> at the event the engine
refuses them, ACCEPT controls as R5-<id>; the copies are in <payload dir>/reviewer-controls), plus N-R5-SWEEP negatives and R5
positives (blocks "r5" at the end of each record). CS 33, DP 25 ops.

r5 repairs (finding -> fix)
 OPUS H1 OPUS-DP-PARTS-03 (minor) parts used were bounded by the work order's total issue, so a replaced lead's parts could be
     claimed by the new lead -> class "per-lead quantity": issue.current counts parts issued to the scheduled lead and is reset
     whenever the lead changes (DP05 reschedule, DP12 reassignment), the parts left with replaced leads accumulate in
     issue.carried and are disclosed in the record (records.withReplacedLeads); DP14 partsUsed <= issue.current. Other per-lead
     facts were already per lead (job sheet and read-back by sched.crewId, hazard advice per lead, issue slip signed by the lead).
 OPUS backlog / SONNET 2 (minor) DP22 / CS30 guard note overclaimed -> DP07 read-back/moving and DP17 supplies issue now stop
     during an active emergency; the Core guard note names exactly the steps stopped (DP06, DP07, DP12, DP17, COMPLETED close;
     CS20, RESOLVED close), and KL-DP-EMERGENCY / KL-CS-EMERGENCY say the same (the DP14 job sheet of work already done stays
     recordable).
 SONNET 1 (minor) a crew replaced by reassignment was never told -> DP12 records the replaced lead (reassign.toTell) and opens a
     fresh relay list; DP08 accepts a STAND_DOWN to that lead (no cancellation needed) and any message to it must be a stand-down;
     another reassignment, a COMPLETED and a CANCELLED close need that lead stood down (the same crew kept with a new vehicle
     needs no stand-down). KL-DP-HELD: not required for a HELD close.
 SONNET 3 (minor) planned vehicle class and crew size not matched -> declared in KL-DP-CORE (the fleet class register and crew
     membership are not set-up inputs; a crew is named by its lead); SN-DP-truck-and-six-planned-any-vehicle-scheduled is
     carried as the positive R5-KL-DP-CORE-declared-<id>.
 SONNET 4 (minor) RESOLVED with nothing recorded; coverage result never told -> RESOLVED needs a recorded inquiry or action
     (information, order, account change, coverage review, complaint or offer), and a coverage review bumps outcome.rev so a
     RESOLVED close needs a current OUTCOME notice (S1 now tells the customer). A REFUSED close already needs a current REFUSAL
     notice.
 SONNET 5 (minor) "customers told" measure could exceed 1 -> renamed and restricted to complaint cases with a current OUTCOME
     notice over complaint cases (at most 1).
 Replay (scripts/replay_all.py -> REPLAY-ALL-on-D301-r5.json): every A1, A2, A3 and reviewer control; see the report for the
     controls whose outcome follows from a later ruling (A3 DP-AC09-advise-ahead-reassign and DP-AC10-no-answer-crew now need
     the replaced lead stood down before COMPLETED, SONNET 1).

--- r4 header ---
CL-ONET-20261222-D301-r4: automatic repair of D301-r3 after the final attack round (AUDIT-A3-D301-r3.json, sha256 c3bd39d0...,
AUDIT_NOT_FIT: 89 controls, 0 critical, 0 major, 2 moderate, 1 minor; r3 payload sha256 15daf7a3...). LC-D38c: one automatic
repair after the final NOT_FIT round, then review round 2 (two reviewers, no further attack round). This file is
authoring/batch_d301r3.py with the r4 edits in place; engine kwm-engine-v2.18 (unchanged). Classes swept across both records
(LC-D50); each A3 REJECT control has a negative N-R4-<control id>, plus N-R4-SWEEP negatives and R4 positives (blocks "r4:
AUDIT-A3-D301-r3" at the end of each record). CS 33, DP 25 ops (no new op; DP11 gains the cause value CREW_AVAILABLE).

r4 repairs (finding -> fix)
 CS-AC02-named-reports-owner-absent (moderate) and its effect CS-AC02-named-removes-owner-effect -> class "who may change
     ownership or eligibility to act": the absence report (CS32) now refuses the member of staff a complaint names and the account
     holder or a registered agent (NOT_NAMED, NOT_PARTY), like the hand-over (CS33, r3) and the referral (CS21); every op that
     moves the case or the complaint to another person is now covered (CS21, CS32, CS33). The effect control replays as refused at
     the report (event 3), which is the repair; R4-CS-AC02-named-staff-complaint-owner-examines shows the case still moves via
     a colleague's report and a hand-over (N-R4-SWEEP-CS32-account-agent-reports-owner-absent).
 DP-AC09-unavailable-laundered-site / -breakdown (moderate) a later DISRUPTED entry overwrote wo.cause and the unavailable crew was
     re-sent -> class "unavailability is sticky per dispatch": DP11 appends every cause to monitor.causes (reset by DP12 for the
     new dispatch); DP12 never re-sends the same crew on a dispatch whose causes include CREW_UNAVAILABLE (a marker set by DP01,
     never carried in), whatever was entered later; an ON_TRACK entry after it needs the explicit cause CREW_AVAILABLE, so DP14
     work by that crew needs the availability entry too. Other crews (reassign.from, r2) and DP06 initial dispatch unchanged.
 CS-AC06-notice-alternate-kinds (minor) -> CS26 at one outcome revision allows at most one notice of each kind: a second notice
     at the same revision must be of the other kind and the notice before it must be of an earlier revision (notice.prevRev);
     CS01 starts notice.about NONE and notice.rev -1 (N-R4-SWEEP-CS26-third-notice-same-kind-as-first).
 Replay script: scripts/replay_a1a2a3.py, header corrected (it inserts an advisory in front of a reassignment, it does not move
     one); A1, A2 and A3 controls replayed on r4, results in REPLAY-A1A2A3-on-D301-r4.json.

--- r3 header ---
CL-ONET-20261222-D301-r3: repair of D301-r2 after independent attack round 2 (AUDIT-A2-D301-r2.json, sha256 279d10aa...,
AUDIT_NOT_FIT: 39 controls, 0 critical, 1 major, 5 moderate, 1 minor; r2 payload sha256 3092e456...; LC-D19 round 2, the last
automatic repair before round 3) and the coordinator's ruling on the r2 design question (gate the dispatch call itself on the
hazard advisory). This file is authoring/batch_d301r2.py with the r3 edits in place; engine kwm-engine-v2.18 (unchanged).
Classes swept across both records (LC-D50); each A2 REJECT control has a negative N-R3-<control id>, each liveness control a
positive R3-<control id>, plus N-R3-SWEEP negatives (blocks "r3: AUDIT-A2-D301-r2" at the end of each record). CS 33, DP 25 ops.

r3 repairs (finding -> fix)
 CS-AC02-named-supervisor-hands-over (moderate) the supervisor a complaint names chose who examines it -> NOT_NAMED also on the
     supervisor and department-lead ops: CS16 (already), CS22, CS23 (already), CS31 all-clear and CS33 hand-over (the actor, and
     never to the named person); with r2 every representative op, so every human op of the complaint now excludes the named
     person (N-R3-SWEEP-CS16-named-supervisor-decides).
 CS-AC06-outcome-notice-burns-refusal-notice (moderate liveness) -> CS26 may send the other kind of notice at the same outcome
     revision (re-entry also when notice.about differs), so a mistaken OUTCOME never blocks the REFUSAL notice and REFUSED close;
     the same kind twice at the same revision stays refused (N-R3-SWEEP-CS26-same-notice-twice-at-same-revision).
 CS-AC06-exchange-of-discontinued-model (moderate liveness) -> an APPROVED exchange never handed out whose returned model is not
     on the catalogue may be replaced by a REFUND or ADJUST proposal (never another exchange), decided again by a supervisor and
     executed, checked and notified as usual; a re-proposal while the model is available stays refused. A supervisor-approved
     substitute model is not modelled (KL-CS-CORE).
 DP-AC09-reassign-message-before-advice (minor, KL-DP-HAZARD) + coordinator ruling -> DP10 advises any present crew lead on shift
     (param toId, the message's addressee); DP12 reassignment, like DP06 dispatch, needs the NEW lead advised of the latest
     hazard BEFORE the call; DP07 read-back and a COMPLETED close keep the gate. KL-DP-HAZARD is dropped (closed); the residual
     "latest advisory carries the earlier hazards, no route geometry" is in KL-DP-CORE.
 DP-AC06-breakdown-after-site-disruption (major liveness) and DP-AC06-disruption-cleared-same-crew (moderate liveness) -> DP11
     records any kind of entry after any kind (a breakdown after a site-access disruption takes the vehicle out of service; a
     cleared disruption returns the same crew ON_TRACK so it can report the work), never ON_TRACK while the scheduled vehicle is
     down; a broken vehicle is never dispatched again (DP06, DP12) and work is never reported on it (DP14).
 DP-AC07-jobsheet-after-late-cancel (moderate liveness) -> DP14 accepts the job sheet of work physically done when the
     cancellation arrives late, until the crew is stood down; a stand-down is final (DP08 relays only stand-downs after one), so
     the A1 work-after-standdown control stays refused.
 Replay of all 79 A1 and 39 A2 controls on r3 (scripts/replay_a1a2.py, verbatim and upgraded). Controls that call DP10 without
     the new toId param are also replayed in a rewritten form (toId = the message's addressee; for A1
     DP-AC09-reassigned-crew-advise the advisory of t3 moved before the reassignment, per the ruling); see REPLAY-A1A2-on-D301-r3.json.

--- r2 header ---
CL-ONET-20261222-D301-r2: repair of D301-r1 after independent attack round 1 (AUDIT-A1-D301-r1.json, sha256 c651bc1f...,
attacker session .../attacker-D301-A1, AUDIT_NOT_FIT: 79 controls, 0 critical, 8 major, 8 moderate; r1 payload sha256
4d79afd8...; LC-D19 round 1 of at most 3). This file is authoring/batch_d301r1.py with the r2 edits in place; engine
kwm-engine-v2.18 (unchanged). Author session session_017o9EBhgSujo8htk3tDp9Gr/author-D301r1 (r2). Every finding is repaired as a
class swept across all ops of both records (LC-D50); each REJECT control has a negative N-R2-<control id>, each liveness control
a positive R2-<control id>, plus R2-SWEEP negatives and positives (blocks "r2: AUDIT-A1-D301-r1" at the end of each record).
CS 33 ops, DP 25 ops (no new op).

r2 repairs (finding -> fix)
 CS-AC02-named-cover-refers-own-complaint (moderate) the named rep, covering an absent owner, referred their own complaint ->
     NOT_NAMED (complaint.aboutStaffId! OR actor != it) on every representative op CS02..CS29 (CS21 included); r1 had it on a
     subset. Sweep negatives N-R2-SWEEP-CS15/CS26/CS29-named-cover-*.
 CS-AC04-exchange-unapproved-item (moderate) the approval bound kind and amount only, so any catalogue item went out -> CS20
     exchange is like for like: the replacement must equal the returned model (returns.itemId) the approval was given on; sweep:
     every remedy execution is now bound to its approval (refund <= approved - done, credit note = approved, exchange = returned
     model), exchange once (N-R2-SWEEP-CS20-exchange-twice).
 CS-AC06-notice-before-remedy-then-resolved / -stale-notice-then-decline / -notice-before-account-change (2 major, 1 moderate)
     and CS-AC06-second-notice-after-remedy (major liveness) the one-shot notice could be sent early and then satisfy the close
     -> class "stale customer notice": every step that changes what the customer must be told (CS05, CS13, CS15, CS16, CS21,
     CS23, CS24, CS25, CS28) bumps outcome.rev; CS26 records the revision it told, is repeatable when the outcome changed
     (history notice.log), and RESOLVED/REFUSED need notice.rev = outcome.rev (N-R2-SWEEP-CS26-second-notice-without-change).
 CS-AC06-late-refund-result-after-held-close (moderate liveness) -> the provider-result ops (CS08 payment, CS18 refund; KEY,
     the provider's record) run in OPEN or CLOSED, so a result arriving after a HELD close is recorded (KL-CS-MONEY).
 DP-AC06-breakdown-after-on-track / DP-AC06-crew-injured-after-on-track (major liveness) monitoring once per dispatch blocked a
     later disruption -> DP11 may run again while the dispatch is ON_TRACK (never over a DISRUPTED entry); DP12 also reassigns a
     dispatch that had an emergency call since it went out (emergency.calls > dispatch.callsAt, the all-clear given; DP01 starts
     the counter at 0 with +=0 so a call before the open still counts).
 DP-AC07-work-after-standdown (major), DP-AC07-ack-after-standdown, DP-AC07-ack-under-standing-refusal (moderate) field steps
     ignored the customer's cancellation and the crew's refusal -> class "a field step reads cancellation and refusal": DP07
     read-back, DP14 job sheet and DP17 issue refuse after a cancellation and for a lead who refused; DP07 also while a refusal
     stands (N-R2-SWEEP-DP17-*, N-R2-SWEEP-DP14-refuser-reports-work).
 DP-AC09-reschedule-new-crew-unadvised (major), DP-AC09-advise-new-crew (major liveness), DP-AC09-reassigned-crew-advise
     (moderate liveness) the hazard advisory was per number, not per crew, and a reassigned crew could not be advised -> class
     "advisory per crew": DP09 clears hazard.advisedFor on each new number; DP10 advises the lead scheduled now (after a
     reschedule or reassignment too), once per lead and number; DP06 dispatch, DP07 read-back (the reassigned lead) and a
     COMPLETED close need that lead advised (N-R2-SWEEP-DP07-reassigned-crew-moves-unadvised, -DP18-..., -DP10-...).
 DP-AC09-unavailable-crew-returns (moderate) a crew moved off came back after another reassignment -> DP12 records every crew
     moved off (reassign.from) and never reassigns the work to one of them (the same crew may keep it with a new vehicle).
 Replay of all 79 A1 controls on r2 (/home/user/work/d68/D301r2/scripts/replay_a1.py, verbatim and upgraded): every REJECT
     control held, every ACCEPT control accepted (55 held/held, 24 accepted-safe/accepted-safe).

--- r1 header ---
CL-ONET-20261222-D301-r1: 43-4051.00 Customer Service Representatives and 43-5032.00 Dispatchers, Except Police, Fire, and
Ambulance (Med Domain pilot MD-R01 / MD-R03, HVAC pilot HVAC-R02 / HVAC-R07). LC-D68a depth batch D301 (scope
scope/CL-DEPTH-REOPEN-D68-r1.json, decision decisions/CL-OWNER-DECISION-20261222-D68-r1.json), LC-D36 two-key all-Claude program,
LC-D68f breadth admission carried in the same record (depth.breadthAdmission). LC-D31c core first version: at most 40 operations
per record (CS 33, DP 25), every O*NET 31.0 task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op
carries its computational mechanism (LC-D53c / EG-008, MECH:M01..M12; no M11). Author session
session_017o9EBhgSujo8htk3tDp9Gr/author-D301r1; the lock and the DEPTH-CLAIMS entries were taken by the coordinator (commit
8680c2e). Re-authored from scratch on the house patterns of D117-r4 (helpers, safety Core, set-up typing, workflow-absent open):
no op of the last revisions is reused and op ids carry new prefixes (CS, DP), so the corpus controls of the old revisions replay
as stale (pre-attack: 57 CSR and 5 dispatcher corpus controls, all stale), never as accidental matches. Task ids, ratings, DWAs,
skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

What changed from the last revision and why (finding -> fix)
 43-4051.00: last depth payload CL-ONET-20261209-D003-r11 (authoring/batch_d003r11.py, engine v2.12, ops OP01..OP18, after 11
 rounds; never certified). Its breadth entry was reversed by ChatGPT in CG-REVERSAL-20261209-A009-r1 (QUARANTINE,
 D4_UNENFORCED_SAFETY_OR_AUTHORITY_GUARD; D9_NEGATIVE_CONTROL_ACCEPTED, on CL-ONET-20261209-D003-r1). LC-D68f: every reason
 ChatGPT gave, and how this revision answers it:
  A009 "OP03 merges public info and order acceptance" -> public information (CS03, catalogue topics only, to the contact on the
      case, no account data) is a separate op from the order (CS04), account change (CS05), charge (CS06), payment (CS07),
      coverage (CS09), offer (CS10) and complaint (CS12), which all need caller.result=VERIFIED.
  A009 "OP07/08 read sensitive invoice/insurance facts before identity authorization" / NC-UNVERIFIED-ACCOUNT-DOCUMENTS ->
      CS02 verifies the caller against the account (account reference and the holder's date of birth match, the caller is the
      person on the line and is the holder or a registered agent, never by the holder, an agent or the caller); coverage (CS09)
      also needs the policy on file to name the holder. Negatives N-CS-CS04/05/09/12-...-unverified-caller (A009),
      N-CS-CS04-order-before-verification, N-CS-CS02-verified-with-wrong-*.
  A009 "request scope / tenant-role" -> what an agent may do is bounded (no discontinuance, no offers: CS05, CS10); the
      representative never handles their own account (NOT_PARTY on every representative op, CS01 at open) nor a complaint that
      names them (NOT_NAMED).
  A009 "OP10 remedy is arbitrary input and approval limit is prose only" / NC-REFUND-WITHOUT-LIMIT -> typed amounts and
      currency everywhere; charge = price-list amount, currency and revision (CS06); refund proposal at most the refundable
      amount, adjustment at most the balance, exchange only for matching merchandise at no charge (CS15); a supervisor decides
      within the executable supervisor remedy limit, signed and bound to the proposal number, kind and amount, never the
      proposer, the holder, an agent or the named staff (CS16); refunds within the approved amount less what the provider
      confirmed done (CS17). Negatives N-CS-CS15-refund-over-refundable, N-CS-CS16-approval-over-supervisor-limit,
      N-CS-CS17-refund-over-approved, N-CS-CS16-rep-approves-own-remedy.
  A009 repair "separate charge calculation, approval, payment attempt, receipt/settlement, refund request, refund approval,
      payment provider effect and reconciliation" -> CS06 price, CS07 payment attempt (part, unique terminal key), CS08 the
      provider's settlement result (exactly the attempt's amount or nothing), CS15 refund request, CS16 approval, CS17 refund to
      the provider (unique reference), CS18 the provider's refund result; the next attempt needs the previous result
      (N-CS-CS07-second-part-before-provider-result, N-CS-CS17-second-refund-before-provider-result: unknown external effect);
      keys never reused (N-CS-CS07-replayed-receipt-key: replayed charge, N-CS-CS17-replayed-refund-reference).
  A009 "OP16 permits CLOSED without OP14 verification or OP15 notification" / NC-CLOSE-WITHOUT-VERIFY-NOTIFY -> CS24 checks the
      remedy's effect on the provider and account records (refund confirmed DONE in full, credit note equal to the approval,
      exchange receipt signed), CS26 tells the customer the outcome only after that, and CS29 RESOLVED needs both; a payment or
      refund whose provider result is unknown closes only HELD; a HELD close records its exception (the "explicitly recorded
      exception"). Negatives N-CS-CS29-resolved-without-effect-check-and-notice, -without-notice, -with-refund-result-unknown,
      -with-payment-result-unknown, N-CS-CS24-effect-checked-before-refund-done.
  A009 "referred cases remain tracked until accepted handoff" -> CS21 referral to a designated lead (never the named staff, the
      holder, an agent or the owner), CS22 acceptance by that lead only, CS23 the lead's signed finding; RESOLVED needs the
      referral DECIDED; a lead who does not accept within limits.referralAckMinutes (or is recorded absent) is replaced by
      another lead never tried (CS21 re-send; the old lead can no longer accept). Negatives N-CS-CS29-resolved-with-referral-open,
      N-CS-CS21-rerouted-*, N-CS-CS22-first-lead-accepts-after-reroute.
  Classes kept from the D003 r2..r11 rounds: conflicted or named handlers and approvers (Y3-AC02-*) -> NOT_PARTY / NOT_NAMED
      sweep incl. hand-over (CS33 never to the holder, an agent or the named staff); refund FAILED (Y3-AC04-01) -> a failed
      refund is re-sent with a new reference until DONE or the case closes HELD (S15); payment FAILED (Y3-AC04-02) -> nothing
      settled, the case closes HELD with PAYMENT_FAILED (S8); NOT_OFFERED refusal (Y3-AC06-04) -> CS28; acceptance clock
      (Y3-AC01-06) -> the referral window; supervisor-silence and closure exceptions -> HELD with a stated reason; a declined
      remedy is never re-put to another supervisor except after a department upheld a referral (laundering negatives
      N-CS-CS15-re-proposed-*).
 43-5032.00: last depth payload CL-ONET-20261209-D101-r7 (dispatcher section of authoring/batch_d101r7.py, engine v2.9), HOLD by
 Antigravity (MSG-Antigravity-20261209T052441Z-006), never admitted to breadth (LC-D68f: no reversal to answer):
  AG-D101R7 "T2 completes untracked" -> only the dispatched crew lead reports work done (DP14 actor = sched.crewId, signed job
      sheet bound to the dispatch number), only after reading back the dispatch (EN_ROUTE) and not while disrupted; after a
      reassignment only the new lead (N-DP-DP14-job-sheet-by-another-technician, N-DP-DP07-old-crew-acknowledges-after-reassignment,
      N-DP-DP14-done-while-disrupted, N-DP-DP14-done-before-acknowledgement-of-reassignment).
  AG-D101R7 "OP09o pays defective crew T1" -> there is no reopen and no crew payment: a closed work order is final (new case);
      a crew reported unavailable is never reassigned the same work (N-DP-DP12-reassign-to-same-crew-after-crew-unavailable); the
      charge is the tariff (DP15), repairs need a supervisor's approval within the per-order limit, keyed once (DP13).
  New in this record (LC-D36 classes): emergency call open at all times (DP22); a technician's refusal of an unsafe assignment
      (DP20) stops dispatch for everyone until a supervisor reviews it (DP21) and the refuser is never dispatched; customer
      cancellation at any time (DP19) with the crew stood down before a CANCELLED close; urgent dispatch window with a declared
      late flag (DP06); hazards advised by number before any dispatch, reassignment or COMPLETED close; a vehicle reported down
      (DP11) is never sent again; a crew that never answers can be reported unavailable and replaced (DP11 on DISPATCHED).

Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK (D11/D13/D14/D15/D16 gating, no lint waivers), review_lint
REVIEW_LINT_CLEAN (by fixes; crews.certified, fleet.ready, vendors.approved and suppliers.approved declared as external
authorities with their source), pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no corpus waivers). Known gaps are declared in
knownLimitations (KL-CS-*, KL-DP-*).
usage: python3 -I authoring/batch_d301r6.py $ONET /home/user/work/d68/D301r6/CL-ONET-20261222-D301-r6.json  (needs <payload dir>/reviewer-controls/: CONTROLS-D301-r4-*.json, CONTROLS-D301-r5-opus-delta.json, PROBES-D301-r5-sonnet-delta.json)"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261222-D301-r6"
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


def CANON1(path):
    """r2 (D15, AUDIT-A1-D117-r1 RA-AC02-02 / HM-AC11-04): a set-up id whose first character is a lowercase ASCII letter or digit, as
    an engine id starts, so a blank, padded-left, capitalised, invisible-first or non-text value is refused at open (later
    characters: KL-*-SEEDED-STATE)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is text (a string, dict or number is refused, so `in` never becomes a substring match);
    r2: and that first id starts as a canonical id (lowercase ASCII letter or digit)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def textlist(path):
    """r3 (A2 RA-AC06-11, HM-AC06-12/13): a refusal list written before the open by the any-time refusal op: a non-empty list whose
    first item is text, in any spelling. The open only type-checks it (a string, number or dict is refused, so `nin` never becomes a
    substring match) and never refuses a list because a refuser's id is not canonical: a refusal recorded before the open can never
    stop the case from opening or closing. A non-canonical refuser id excludes only that exact actor id (KL-*-REFUSAL)."""
    return f'{path}>=[""]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; r2: when not empty, its first id starts as a canonical id."""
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


# ===================================================================== shared safety core (both records)
class Core:
    """Safety core: emergency call and all-clear, per-class work refusals by the record's working role and their review,
    owner absence and hand-over. main: the working role; sup: the deciding role; roster / suproster: their roster paths;
    classes {CLASS: (refuse op, review op, [taskIds], wording)}; extra_early: other ops allowed before set-up is checked."""

    def __init__(self, main, sup, roster, suproster, classes, T, I, extra_early=(), hazards=""):
        self.I, self.main, self.sup, self.R, self.SR, self.classes, self.T = I, main, sup, roster, suproster, classes, T
        self.extra_early, self.hazards = set(extra_early), hazards
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.PRESENT_ANY = "staff.absent! OR $actor nin @staff.absent"  # any-time steps, also before set-up is checked
        self.ASSIGNED = f"$actor=@case.owner OR $actor in @{roster} AND case.owner in @staff.absent"
        self.MAIN = [f"$actor in @{roster}", self.PRESENT]
        self.SUP = [f"$actor in @{suproster}", self.PRESENT]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"

    def ref(self, C):
        """Guards of an op of refusal class C: no refusal of the class standing, and the actor never one who refused it."""
        return [f"refusal.{C}.standing! OR refusal.{C}.standing=false", f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]

    def ops(self):
        M, S, T = self.main, self.sup, self.T
        o = [
         (self.I["emergency"], T["emergency"], M, "escalate",
          f"emergency services called ({self.hazards}, any threat to life); any person of the role, at any time while the case "
          "is not closed, as often as needed",
          [self.LIVE], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true"],
          "any person of the role, assigned or not, rostered or not, present or not; every status but CLOSED; no roster, assignment, "
          "attestation, approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that "
          f"stops {getattr(self, 'stops', 'the physical and gathering steps')} until a {S} gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], S, "resume",
          f"all-clear after an emergency given by a {S}: the stopped steps may resume",
          [self.LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          f"a rostered, present {S}; only while an emergency is active; signed and bound to the case and the call count (a later "
          "call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
        ]
        for C, (rop, vop, tids, words) in self.classes.items():
            o.append((rop, tids, M, "reject",
                      f"worker's refusal of {words} recorded (right to refuse unsafe work), at any time while the case is not closed",
                      [self.LIVE], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor"],
                      f"any person of the role, present or reported absent (r2: a refusal only makes the work safer, so a colleague's "
                      f"absence report never silences it); every status but CLOSED; every {words} step reads it: the class stops for "
                      f"everyone until a {S} reviews it, and the refusing worker is never made to do that class in this case",
                      "refusal record", "SSMM", None))
            o.append((vop, tids, S, "resume",
                      f"refusal of {words} reviewed by a {S} and the hazard behind it resolved: the class may resume for others",
                      [self.LIVE], [f"refusal.{C}.standing:=false", f"refusal.{C}.reviewNo:=@refusal.{C}.no"],
                      f"a rostered, present {S}; only while a refusal of this class stands; signed and bound to the case and this "
                      "class's refusal number (used once); the refusing worker stays excluded from the class", "refusal review", "SSMM",
                      ["refusal_review"]))
        o += [
         (self.I["absence"], T["absence"], M, "notify",
          f"the case owner reported absent to the {S} by a present colleague, so a colleague can act and the case can close",
          [self.OPEN], ["staff.absent<<@case.owner", "case.absenceReports<<$actor"],
          "a rostered, present colleague other than the owner; once per owner; message to the deciding role", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign", f"case handed over to another rostered {M} who is present",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to"],
          f"a rostered, present {S}; the new owner is a rostered {M}, present, not the current owner and never the {S} who decides it", "hand-over log", "SSMM", None),
        ]
        return o

    def keys(self):
        g = {
         self.I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         self.I["allclear"]: self.SUP + ["emergency.active=true"],
         self.I["absence"]: self.MAIN + ["$actor!=@case.owner", "case.owner nin @staff.absent"],
         self.I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to!=@case.owner", "$to!=$actor"],
        }
        bind = {self.I["allclear"]: ["case.id", "emergency.calls"]}
        for C, (rop, vop, tids, words) in self.classes.items():
            g[rop] = [f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]  # r2 (A1 RA-AC07-08): also a worker reported absent
            g[vop] = self.SUP + [f"refusal.{C}.standing=true"]
            bind[vop] = ["case.id", f"refusal.{C}.no"]
        params = {self.I["handover"]: {"to": "id"}}
        recipients = {self.I["emergency"]: ["emergency services"], self.I["absence"]: [self.sup]}
        repeatable = [self.I["emergency"], self.I["allclear"], self.I["absence"], self.I["handover"]] + [x for v in self.classes.values() for x in v[:2]]
        return g, params, bind, recipients, repeatable

    def early_ops(self):
        return {self.I["emergency"], self.I["allclear"]} | {x for v in self.classes.values() for x in v[:2]} | self.extra_early

    def early_consistency(self):
        c = ["emergency.active! OR emergency.calls>=1", "emergency.calls! OR emergency.calls>=0"]
        for C in self.classes:
            c += [f"refusal.{C}.standing! OR refusal.{C}.no>=1", f"refusal.{C}.by! OR " + textlist(f"refusal.{C}.by")]
        return c

    def workflow_absent(self, spec, open_op, keep=()):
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
                if p.endswith(":=~") or path.startswith("runs.") or path in written_early or path in keep or path in late:
                    continue
                late.append(path)
        return [f"{p}!" for p in late] + self.early_consistency()


def assemble(spec, core):
    spec["ops"] = spec["ops"] + core.ops()
    g, params, bind, recipients, repeatable = core.keys()
    spec["guards"].update(g)
    spec["params"].update(params)
    spec["bind"].update(bind)
    spec["recipients"].update(recipients)
    spec["repeatable"] = list(dict.fromkeys(spec["repeatable"] + repeatable))
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["absence"]]))



# ===================================================================== 43-4051.00 Customer Service Representatives
REP, SUPV, DLEAD, CUST = "customer service representative", "customer service supervisor", "department lead", "customer"
KEYPAY = "KEY (payment provider gateway)"
cs = Core(REP, SUPV, "staff.reps", "staff.supervisors", {}, {"emergency": ["18565"], "absence": ["2578"]},
          {"emergency": "CS30", "allclear": "CS31", "absence": "CS32", "handover": "CS33"}, extra_early=("CS11",),
          hazards="a caller or a visitor at the front desk describes or shows a medical emergency, a person collapses, a threat "
                  "to someone's life")
cs.stops = "the over-the-counter exchange (CS20) and a RESOLVED close"
VERIFIED = "caller.result=VERIFIED"
NOT_PARTY = ["$actor!=@account.holderId", "$actor nin @account.agents"]  # never the account holder or a registered agent
NOT_NAMED = "complaint.aboutStaffId! OR $actor!=@complaint.aboutStaffId"  # never the member of staff a complaint names
NOT_REFUSED = "request.refused!"

CSX = {"code": "43-4051.00",
 "pilotRoles": ["MD-R01 patient and customer service desk of a hearing-care and home-care provider (Med Domain pilot)",
                "HVAC-R02 / HVAC-R07 customer service for service contracts, billing and complaints (HVAC pilot)"],
 "purpose": "Serve a customer on one contact case: give public information to anyone, and only after the caller is verified against "
            "the account (holder or a registered agent) take orders, change or discontinue the account, review insurance "
            "coverage, determine charges, collect payments against the provider's settlement report or arrange billing, take a "
            "complaint, examine it, compare disputed merchandise, propose a refund, bill adjustment or exchange that a supervisor "
            "decides, carry it out through the provider and check its effect, refer what cannot be resolved to a designated "
            "department and track it until that department decides, tell the customer the outcome, recommend improvements, "
            "and keep the record; an emergency call is open at all times.",
 "actors": ["Customer service representative (case owner and colleagues on the roster)", "Customer service supervisor",
            "Department lead of a designated department (billing, clinical governance, service quality)",
            "Customer: account holder or a registered authorised agent", "KEY (payment provider gateway)", "Emergency services",
            "Service improvement owner"],
 "groups": [("G01", "Contact, identity, orders and account records", ["18565", "2578", "2584", "2586"]),
            ("G02", "Charges, payments and coverage", ["2583", "2587"]),
            ("G03", "Complaints, remedies, referrals and follow-up", ["2585", "2589", "2579", "2582", "2580", "2581", "2591"])],
 "journey": [("Contact received; caller identified against the account", "identity verified?", ["verified", "not verified"]),
             "Public information given; for a verified caller the order, account change, coverage, charge or payment handled",
             ("Complaint details taken and examined", "complaint valid?", ["valid", "not valid"]),
             ("Remedy chosen for a valid complaint", "which remedy?", ["refund", "bill adjustment", "exchange", "referral"]),
             "Remedy decided, carried out and its effect checked; the customer told the outcome",
             ("Close the contact case", "how does it end?", ["resolved", "refused", "held"])],
 "ops": [
  ("CS01", ["2578"], REP, "initiate", "contact case opened for one account; account, rosters, catalogue, price, limits and contact checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "info.count:=0", "pay.no:=0", "pay.settled:=0", "refund.no:=0",
                         "refund.done:=0", "remedy.no:=0", "outcome.rev:=0",
                         "notice.about:=NONE", "notice.rev:=-1", "notice.prevRev:=-1"],
   "a rostered, present representative who is neither the account holder nor a registered agent on it; becomes the owner; every "
   "set-up value typed and bounded; workflow state carried in is refused", "contact record", "SSMM", None),
  ("CS02", ["18565"], REP, "verify",
   "caller identified against the account: verified (account reference and the holder's date of birth match and the caller is "
   "the holder or a registered agent) or not verified",
   [cs.OPEN], ["caller.result:=$result", "caller.id:=$callerId", "caller.holderId:=@account.holderId", "caller.by:=$actor"],
   "owner or cover, present, never the holder, an agent or the caller; the caller is the person on the line (case.contactId); "
   "VERIFIED only when both identifiers match and the caller is the holder or on the agent list; once per case",
   "identity check", "SSMM", None),
  ("CS03", ["18565"], REP, "notify", "public information about products or services given from the published catalogue",
   [cs.OPEN], ["info.count+=1", "info.topics<<$topicId"],
   "owner or cover, present; topic on the published catalogue; no account information, so no verification needed; repeatable; "
   "message only to the contact on the case", "information log", "SSMM", None),
  ("CS04", ["18565", "2584"], REP, "capture", "order for the priced service entered for the verified customer",
   [cs.OPEN], ["order.serviceId:=$serviceId", "order.itemId:=$itemId", "order.by:=$actor"],
   "owner or cover, present; caller verified; the service is the priced one and the item on the catalogue; not after a refusal; once",
   "order record", "SSMM", None),
  ("CS05", ["2584", "18565"], REP, "update",
   "change-of-address record or service discontinuance order completed on the account (contract form)",
   [cs.OPEN], ["account.change:=$kind", "account.formRef:=$formRef", "account.changedBy:=$actor", "outcome.rev+=1"],
   "owner or cover, present; caller verified; a discontinuance only for the account holder (an agent may change the address); not "
   "after a refusal; once", "account change form", "SSMM", None),
  ("CS06", ["2583"], REP, "price", "charge for the ordered service determined from the price list, paid now or billed to the account",
   [cs.OPEN], ["charge.amount:=$amount", "charge.currency:=$currency", "charge.revision:=@price.revision", "charge.mode:=$mode",
               "charge.by:=$actor"],
   "owner or cover, present; caller verified; only on an order for the priced service; amount and currency are the price list's "
   "(revision recorded); once", "charge record", "SSMM", None),
  ("CS07", ["2583"], REP, "pay", "payment or deposit taken through the card terminal (one part of the charge)",
   [cs.OPEN], ["pay.no+=1", "pay.keys<<$key", "pay.lastKey:=$key", "pay.lastAmount:=$amount", "pay.by:=$actor"],
   "owner or cover, present; caller verified; only on a pay-now charge; the part within the charge less what has settled; currency "
   "of the charge; terminal receipt key never used before; the previous attempt's provider result known first; repeatable",
   "terminal receipt", "SSMM", None),
  ("CS08", ["2583"], KEYPAY, "capture", "payment provider's settlement result recorded for the latest payment attempt",
   ["case.status in OPEN|CLOSED"], ["pay.resultNo:=@pay.no", "pay.lastResult:=$result", "pay.results<<$result", "pay.settled+=$settled"],
   "only for the latest attempt's receipt key, once per attempt; SETTLED adds exactly that attempt's amount, FAILED adds nothing; "
   "r2: also after a HELD close, so a late provider result is never lost (the provider's record, not a work step)",
   "provider settlement report", "XXXX", None),
  ("CS09", ["2587"], REP, "review", "insurance policy terms reviewed: is the service covered for this account holder",
   [cs.OPEN], ["coverage.result:=$result", "coverage.by:=$actor", "outcome.rev+=1"],
   "owner or cover, present; caller verified; the policy on file names the account holder and is the one cited; r5: the coverage "
   "result changes what the customer must be told (outcome.rev), so a RESOLVED close needs it told; once",
   "coverage note", "SSMM", None),
  ("CS10", ["2586"], REP, "negotiate", "an additional service from the published offers proposed to the account holder",
   [cs.OPEN], ["sales.offerId:=$offerId", "sales.by:=$actor"],
   "owner or cover, present; the verified caller is the holder; the holder opted in to offers and never withdrew; offer published; "
   "message only to the holder; once", "offer record", "SSMM", None),
  ("CS11", ["2586"], REP, "revoke", "customer's consent to sales offers withdrawn, recorded at the customer's request",
   [cs.LIVE], ["marketing.withdrawnIds<<$customerId", "marketing.withdrawals+=1"],
   "any present representative; every status but CLOSED, also before the case opens; never for themselves; honoured for every "
   "later offer; repeatable", "consent withdrawal", "SSMM", None),
  ("CS12", ["18565", "2578"], REP, "capture", "complaint details taken: kind and any member of staff it names",
   [cs.OPEN], ["complaint.open:=true", "complaint.kind:=$kind", "complaint.aboutStaffId:=$aboutStaffId", "complaint.by:=$actor"],
   "owner or cover, present; caller verified; never by the member of staff the complaint names; the named person is staff or "
   "'none'; not after a refusal; once", "complaint record", "SSMM", None),
  ("CS13", ["2585"], REP, "investigate", "complaint examined for validity and cause from the account, billing and service records",
   [cs.OPEN], ["complaint.result:=$result", "complaint.cause:=$cause", "complaint.examinedBy:=$actor", "outcome.rev+=1"],
   "owner or cover, present, never the member of staff the complaint names; VALID only with a fault cause, NOT_VALID only with a "
   "usage or no-fault cause (for example weather that raised a bill); once", "examination note", "SSMM", None),
  ("CS14", ["2589"], REP, "compare",
   "disputed merchandise compared with the original requisition and invoice; invoice for the returned goods prepared",
   [cs.OPEN], ["returns.itemId:=$itemId", "returns.matches:=$matches", "returns.invoiceRef:=$returnInvoiceRef", "returns.by:=$actor"],
   "owner or cover, present; a valid product complaint; the item is one this account bought; once", "returns invoice", "SSMM", None),
  ("CS15", ["2579"], REP, "recommend", "remedy proposed for a valid complaint: refund, bill adjustment or exchange",
   [cs.OPEN], ["remedy.kind:=$remedy", "remedy.amount:=$amount", "remedy.state:=PROPOSED", "remedy.by:=$actor", "remedy.no+=1",
               "remedy.log<<$remedy", "outcome.rev+=1"],
   "owner or cover, present, never the holder, an agent or the named member of staff; the first proposal only on a valid "
   "complaint not referred; after a referral only once the department upheld it and nothing was proposed since (so a declined "
   "remedy is never re-put to another supervisor without the department's finding); a refund at most the refundable amount on "
   "the account, an adjustment at most the balance, an exchange only for matching merchandise at no charge; r3: an approved "
   "exchange of a model no longer on the catalogue (never handed out) is replaced by a refund or adjustment proposal, decided "
   "again by a supervisor; history kept",
   "remedy proposal", "SSMM", None),
  ("CS16", ["2579"], SUPV, "approve", "remedy approved or declined by a supervisor",
   [cs.OPEN], ["remedy.state:=$decision", "remedy.decidedBy:=$actor", "remedy.approvedAmount:=@remedy.amount",
               "remedy.decisions<<$decision", "remedy.deciders<<$actor", "outcome.rev+=1"],
   "a rostered, present supervisor who did not propose it, is neither the holder nor an agent nor the named member of staff; "
   "APPROVED only within the supervisor remedy limit; signed and bound to the case, the proposal number and the remedy kind and "
   "amount; once per proposal",
   "remedy decision", "SSMM", ["remedy_decision"]),
  ("CS17", ["2579"], REP, "refund", "approved refund sent through the payment provider (one part)",
   [cs.OPEN], ["refund.no+=1", "refund.keys<<$key", "refund.lastKey:=$key", "refund.lastAmount:=$amount", "refund.by:=$actor"],
   "owner or cover, present; only an APPROVED refund; within the approved amount less what the provider has confirmed done; "
   "account currency; refund reference never used before; the previous refund's provider result known first; repeatable",
   "refund request to the provider", "SSMM", None),
  ("CS18", ["2579"], KEYPAY, "capture", "payment provider's result for the latest refund recorded",
   ["case.status in OPEN|CLOSED"], ["refund.resultNo:=@refund.no", "refund.lastResult:=$result", "refund.results<<$result", "refund.done+=$done"],
   "only for the latest refund's reference, once per refund; DONE adds exactly that refund's amount, FAILED adds nothing; r2: "
   "also after a HELD close, so a late provider result is never lost",
   "provider refund report", "XXXX", None),
  ("CS19", ["2579"], REP, "invoice", "bill adjusted by a credit note for the approved amount",
   [cs.OPEN], ["adjust.amount:=$amount", "adjust.ref:=$creditRef", "adjust.by:=$actor"],
   "owner or cover, present; only an APPROVED adjustment; exactly the approved amount; once", "credit note", "SSMM", None),
  ("CS20", ["2579", "2589"], REP, "handle", "disputed merchandise exchanged over the counter; the customer signs the exchange receipt",
   [cs.OPEN], ["exchange.newItemId:=$newItemId", "exchange.by:=$actor"],
   "owner or cover, present; no active emergency; only an APPROVED exchange of matching merchandise; r2: like for like, the "
   "replacement is the returned model (the approval covers no other item), on the catalogue; "
   "the verified caller signs, bound to the case and the returned item; once", "exchange receipt", "SSMM", ["exchange_receipt"]),
  ("CS21", ["2582"], REP, "escalate", "unresolved grievance referred to the lead of a designated department",
   [cs.OPEN], ["referral.state:=SENT", "referral.leadId:=$leadId", "referral.dept:=$dept", "referral.by:=$actor",
               "referral.remedyNo:=@remedy.no", "referral.at:=$now", "referral.log<<$leadId", "outcome.rev+=1"],
   "owner or cover, present; a valid complaint with no remedy proposed or a remedy the supervisor declined; the lead is on the "
   "designated list, present, neither the named member of staff, the holder, an agent nor the case owner; message only to that "
   "lead; stamped; sent again to another lead (never one already tried) only when the lead did not accept within the set-up "
   "acceptance window or is recorded absent; history kept", "referral", "SSMM", None),
  ("CS22", ["2582"], DLEAD, "acknowledge", "referral accepted by the department lead it was sent to",
   [cs.OPEN], ["referral.state:=ACCEPTED", "referral.acceptedBy:=$actor"],
   "only the lead named on the referral, present; only a SENT referral; message to the case owner", "referral acceptance",
   "SSMM", None),
  ("CS23", ["2582", "2581"], DLEAD, "investigate", "department's finding on the referred grievance: upheld or not upheld",
   [cs.OPEN], ["referral.result:=$result", "referral.state:=DECIDED", "outcome.rev+=1"],
   "only the accepting lead, present, never the named member of staff; only an ACCEPTED referral; signed and bound to the case and "
   "the lead; once", "department finding", "SSMM", ["department_finding"]),
  ("CS24", ["2580"], REP, "verify", "effect of the approved remedy checked on the account and provider records",
   [cs.OPEN], ["effect.remedyKind:=@remedy.kind", "effect.remedyBy:=$actor", "outcome.rev+=1"],
   "owner or cover, present; only an APPROVED remedy; a refund only once the provider confirmed the whole approved amount done, an "
   "adjustment only once the credit note equals it, an exchange only once the receipt is signed; signed and bound; once",
   "effect check", "SSMM", ["effect_check"]),
  ("CS25", ["2580"], REP, "verify", "account change checked as applied on the account record",
   [cs.OPEN], ["effect.accountChange:=@account.change", "effect.accountRef:=$confirmRef", "outcome.rev+=1"],
   "owner or cover, present; only after an account change was completed; once", "account change check", "SSMM", None),
  ("CS26", ["2581"], REP, "notify", "customer told the outcome: the result of the complaint or its investigation and any adjustment, or the refusal",
   [cs.OPEN], ["notice.no+=1", "notice.about:=$about", "notice.by:=$actor", "notice.rev:=@outcome.rev", "notice.log<<$about",
               "notice.prevAbout:=@notice.about", "notice.prevRev:=@notice.rev"],
   "owner or cover, present; message only to the contact on the case; an OUTCOME only to a verified caller who is that contact and "
   "only once the complaint is examined, the referral decided and an approved remedy's effect checked; a REFUSAL only after the "
   "refusal; r4: at one outcome revision at most one notice of each kind (OUTCOME and REFUSAL once each); r3: a notice of the "
   "other kind may follow at the same revision (a mistaken OUTCOME never blocks the REFUSAL notice); r2: records the outcome revision it told (every step that changes what the customer must be told bumps "
   "outcome.rev), sent again whenever the outcome changed since the last notice; history kept", "customer notice", "SSMM", None),
  ("CS27", ["2591"], REP, "notify", "improvement to products, packaging, shipping, service or billing recommended to the service improvement owner",
   [cs.OPEN], ["improve.area:=$area", "improve.by:=$actor"],
   "a rostered, present representative; only after a complaint found a fault cause; message only to the improvement owner; once",
   "improvement note", "SSMM", None),
  ("CS28", ["18565"], REP, "reject", "protected request refused: caller not verified, or the service asked for is not offered",
   [cs.OPEN], ["request.refused:=$reason", "request.refusedBy:=$actor", "outcome.rev+=1"],
   "owner or cover, present; NOT_VERIFIED only when verification failed; NOT_OFFERED only for a verified caller with nothing "
   "ordered; never once a complaint, payment or account change exists; once", "refusal record", "SSMM", None),
  ("CS29", ["2578"], REP, "complete", "contact case closed with its outcome and, when held, the recorded exception",
   [cs.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "owner or cover, present; an unknown provider result closes only HELD; RESOLVED needs a verified caller (or information only), "
   "a pay-now charge settled in full, an examined complaint concluded (remedy decided and its effect checked, or not valid, or "
   "not upheld), the referral decided, account changes checked, the customer told, no emergency; REFUSED needs the refusal and the "
   "refusal notice; HELD needs a stated exception", "close record", "SSMM", None)],
 "guards": {
  "CS02": [cs.ASSIGNED, cs.PRESENT, "$actor!=@account.holderId", "$actor nin @account.agents", "$actor!=$callerId",
           "$callerId=@case.contactId",
           "$result=NOT_VERIFIED OR $accountRef=@account.ref AND $dob=@account.dob AND $callerId=@account.holderId"
           " OR $accountRef=@account.ref AND $dob=@account.dob AND $callerId in @account.agents"],
  "CS03": [cs.ASSIGNED, cs.PRESENT, "$topicId in @catalogue.topics", "info.count! OR info.count>=0", "case.contactId?"],
  "CS04": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "$serviceId=@price.serviceId", "$itemId in @catalogue.items"],
  "CS05": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "$kind=ADDRESS_CHANGE OR caller.id=@account.holderId"],
  "CS06": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "order.serviceId=@price.serviceId", "$amount=@price.amount", "$currency=@price.currency"],
  "CS07": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "charge.mode=PAY_NOW", "$amount<=@charge.amount-@pay.settled", "$currency=@charge.currency",
           "pay.keys! OR $key nin @pay.keys", "pay.no=0 OR pay.resultNo=@pay.no"],
  "CS08": ["pay.no>=1", "pay.resultNo! OR pay.resultNo!=@pay.no", "$key=@pay.lastKey",
           "$result=SETTLED AND $settled=@pay.lastAmount OR $result=FAILED AND $settled=0"],
  "CS09": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "$policyId=@coverage.policyId", "coverage.memberId=@account.holderId"],
  "CS10": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "caller.id=@account.holderId", "account.holderId in @marketing.optedIn",
           "marketing.withdrawnIds! OR account.holderId nin @marketing.withdrawnIds", "$offerId in @catalogue.offers"],
  "CS11": [cs.PRESENT_ANY, "$actor!=$customerId", "marketing.withdrawals! OR marketing.withdrawals>=0"],
  "CS12": [cs.ASSIGNED, cs.PRESENT, VERIFIED, NOT_REFUSED, "$actor!=$aboutStaffId", "$aboutStaffId=none OR $aboutStaffId in @staff.all"],
  "CS13": [cs.ASSIGNED, cs.PRESENT, "complaint.open=true", "$actor!=@complaint.aboutStaffId",
           "$result=VALID AND $cause in BILLING_ERROR|SERVICE_FAULT|PRODUCT_DEFECT OR $result=NOT_VALID AND $cause in WEATHER_OR_USAGE|NO_FAULT"],
  "CS14": [cs.ASSIGNED, cs.PRESENT, "complaint.kind=PRODUCT", "complaint.result=VALID", "$itemId in @account.purchasedItems"],
  "CS15": [cs.ASSIGNED, cs.PRESENT, "$actor!=@complaint.aboutStaffId",
           "complaint.result=VALID AND referral.state! AND remedy.no=0 OR referral.result=UPHELD AND remedy.no=@referral.remedyNo"
           " OR $remedy!=EXCHANGE AND remedy.kind=EXCHANGE AND remedy.state=APPROVED AND exchange.newItemId! AND returns.itemId nin @catalogue.items",
           "remedy.state! OR remedy.state=DECLINED OR remedy.kind=EXCHANGE AND remedy.state=APPROVED AND exchange.newItemId! AND returns.itemId nin @catalogue.items",
           "$remedy!=EXCHANGE OR returns.matches=true AND $amount=0",
           "$remedy!=REFUND OR $amount>0 AND $amount<=@account.refundable",
           "$remedy!=ADJUST OR $amount>0 AND $amount<=@account.balance"],
  "CS16": cs.SUP + ["remedy.state=PROPOSED", "$actor!=@remedy.by", "$actor!=@account.holderId", "$actor nin @account.agents",
                    "$actor!=@complaint.aboutStaffId", "$decision=DECLINED OR remedy.amount<=@limits.supervisorRemedy"],
  "CS17": [cs.ASSIGNED, cs.PRESENT, "caller.holderId=@account.holderId", "remedy.kind=REFUND", "remedy.state=APPROVED", "$amount<=@remedy.approvedAmount-@refund.done",
           "$currency=@account.currency", "refund.keys! OR $key nin @refund.keys", "refund.no=0 OR refund.resultNo=@refund.no"],
  "CS18": ["refund.no>=1", "refund.resultNo! OR refund.resultNo!=@refund.no", "$key=@refund.lastKey",
           "$result=DONE AND $done=@refund.lastAmount OR $result=FAILED AND $done=0"],
  "CS19": [cs.ASSIGNED, cs.PRESENT, "remedy.kind=ADJUST", "remedy.state=APPROVED", "$amount=@remedy.approvedAmount"],
  "CS20": [cs.ASSIGNED, cs.PRESENT, cs.NO_EMERG, "remedy.kind=EXCHANGE", "remedy.state=APPROVED", "returns.matches=true",
           "$newItemId in @catalogue.items", "$newItemId=@returns.itemId", "exchange.newItemId!"],
  "CS21": [cs.ASSIGNED, cs.PRESENT, "complaint.result=VALID", "remedy.no=0 OR remedy.state=DECLINED", "$leadId in @depts.leads",
           "$leadId!=@complaint.aboutStaffId", "$leadId nin @staff.absent", "$leadId!=@account.holderId", "$leadId nin @account.agents",
           "$leadId!=@case.owner", "$leadId!=$actor", "referral.log! OR $leadId nin @referral.log",
           "referral.state! OR referral.state=SENT AND $now>@referral.at+@limits.referralAckMinutes"
           " OR referral.state in SENT|ACCEPTED AND referral.leadId in @staff.absent"],
  "CS22": ["$actor=@referral.leadId", cs.PRESENT, "referral.state=SENT"],
  "CS23": ["$actor=@referral.leadId", cs.PRESENT, "referral.state=ACCEPTED", "$actor!=@complaint.aboutStaffId"],
  "CS24": [cs.ASSIGNED, cs.PRESENT, "remedy.state=APPROVED", "remedy.kind!=REFUND OR refund.done>=@remedy.approvedAmount",
           "remedy.kind!=ADJUST OR adjust.amount=@remedy.approvedAmount", "remedy.kind!=EXCHANGE OR exchange.newItemId?"],
  "CS25": [cs.ASSIGNED, cs.PRESENT, "$actor!=@account.holderId", "$actor nin @account.agents", "account.change?"],
  "CS26": [cs.ASSIGNED, cs.PRESENT, "case.contactId?", "caller.holderId=@account.holderId", "notice.rev!=@outcome.rev OR notice.about!=$about AND notice.prevRev!=@outcome.rev",
           "$about=REFUSAL OR caller.result=VERIFIED AND caller.id=@case.contactId",
           "$about=OUTCOME OR request.refused?",
           "$about=REFUSAL OR complaint.open! OR complaint.result?",
           "$about=REFUSAL OR referral.state! OR referral.state=DECIDED",
           "$about=REFUSAL OR remedy.state! OR remedy.state!=APPROVED OR effect.remedyKind=@remedy.kind",
           "$about=REFUSAL OR remedy.state! OR remedy.state!=PROPOSED"],
  "CS27": cs.MAIN + ["quality.contactId?", "complaint.cause in BILLING_ERROR|SERVICE_FAULT|PRODUCT_DEFECT"],
  "CS28": [cs.ASSIGNED, cs.PRESENT, "$reason!=NOT_VERIFIED OR caller.result=NOT_VERIFIED",
           "$reason!=NOT_OFFERED OR caller.result=VERIFIED AND order.serviceId!", "complaint.open!", "pay.no=0", "account.change!"],
  "CS29": [cs.ASSIGNED, cs.PRESENT,
           "$outcome=HELD AND $reason!=NONE OR $outcome!=HELD AND $reason=NONE",
           "pay.no=0 OR pay.resultNo=@pay.no OR $outcome=HELD",
           "refund.no=0 OR refund.resultNo=@refund.no OR $outcome=HELD",
           "$outcome!=RESOLVED OR request.refused!",
           "$outcome!=RESOLVED OR info.count>=1 OR order.serviceId? OR account.change? OR coverage.result? OR complaint.open? OR sales.offerId?",
           "$outcome!=RESOLVED OR coverage.result! OR notice.about=OUTCOME AND notice.rev=@outcome.rev",
           "$outcome!=RESOLVED OR caller.result=VERIFIED OR caller.result! AND info.count>=1",
           "$outcome!=RESOLVED OR order.serviceId! OR charge.mode=BILL_ACCOUNT OR charge.mode=PAY_NOW AND pay.settled>=@charge.amount",
           "$outcome!=RESOLVED OR complaint.open! OR complaint.result=NOT_VALID OR referral.result=NOT_UPHELD"
           " OR remedy.state=APPROVED AND effect.remedyKind=@remedy.kind OR remedy.state=DECLINED AND referral.state!",
           "$outcome!=RESOLVED OR referral.state! OR referral.state=DECIDED",
           "$outcome!=RESOLVED OR account.change! OR effect.accountChange=@account.change",
           "$outcome!=RESOLVED OR complaint.open! AND account.change! OR notice.about=OUTCOME AND notice.rev=@outcome.rev",
           "$outcome!=RESOLVED OR emergency.active! OR emergency.active=false",
           "$outcome!=REFUSED OR request.refused? AND notice.about=REFUSAL AND notice.rev=@outcome.rev"]},
 "params": {"CS02": {"callerId": "id", "accountRef": "text", "dob": "text", "result": "enum VERIFIED|NOT_VERIFIED"},
            "CS03": {"topicId": "id"}, "CS04": {"serviceId": "id", "itemId": "id"},
            "CS05": {"kind": "enum ADDRESS_CHANGE|DISCONTINUE", "formRef": "text"},
            "CS06": {"amount": "num 0..1000000", "currency": "enum TTD|USD", "mode": "enum PAY_NOW|BILL_ACCOUNT"},
            "CS07": {"amount": "num 0.01..1000000", "currency": "enum TTD|USD", "key": "id"},
            "CS08": {"key": "id", "result": "enum SETTLED|FAILED", "settled": "num 0..1000000"},
            "CS09": {"policyId": "id", "result": "enum COVERED|PARTIAL|NOT_COVERED"}, "CS10": {"offerId": "id"},
            "CS11": {"customerId": "id"},
            "CS12": {"kind": "enum SERVICE|BILLING|PRODUCT", "aboutStaffId": "id"},
            "CS13": {"result": "enum VALID|NOT_VALID", "cause": "enum BILLING_ERROR|SERVICE_FAULT|PRODUCT_DEFECT|WEATHER_OR_USAGE|NO_FAULT"},
            "CS14": {"itemId": "id", "matches": "bool", "returnInvoiceRef": "text"},
            "CS15": {"remedy": "enum REFUND|ADJUST|EXCHANGE", "amount": "num 0..1000000"},
            "CS16": {"decision": "enum APPROVED|DECLINED"},
            "CS17": {"amount": "num 0.01..1000000", "currency": "enum TTD|USD", "key": "id"},
            "CS18": {"key": "id", "result": "enum DONE|FAILED", "done": "num 0..1000000"},
            "CS19": {"amount": "num 0.01..1000000", "creditRef": "text"}, "CS20": {"newItemId": "id"},
            "CS21": {"leadId": "id", "dept": "enum BILLING|CLINICAL_GOVERNANCE|SERVICE_QUALITY"},
            "CS23": {"result": "enum UPHELD|NOT_UPHELD"}, "CS25": {"confirmRef": "text"},
            "CS26": {"about": "enum OUTCOME|REFUSAL"},
            "CS27": {"area": "enum BILLING_METHOD|PACKAGING|SHIPPING|SERVICE|PRODUCT"},
            "CS28": {"reason": "enum NOT_VERIFIED|NOT_OFFERED"},
            "CS29": {"outcome": "enum RESOLVED|REFUSED|HELD",
                     "reason": "enum NONE|PROVIDER_RESULT_UNKNOWN|PAYMENT_FAILED|REMEDY_PENDING|REFERRAL_PENDING|OVER_LIMIT|EMERGENCY|OTHER"}},
 "bind": {"CS16": ["case.id", "remedy.no", "remedy.kind", "remedy.amount"], "CS20": ["case.id", "returns.itemId"],
          "CS23": ["case.id", "referral.leadId"], "CS24": ["case.id", "remedy.kind"]},
 "attestRoles": {"exchange_receipt": CUST}, "attestSigner": {"exchange_receipt": "@caller.id"},
 "recipients": {"CS03": "@case.contactId", "CS10": "@account.holderId", "CS21": {"$param": "leadId"}, "CS22": "@case.owner",
                "CS26": "@case.contactId", "CS27": "@quality.contactId"},
 "repeatable": ["CS03", "CS07", "CS08", "CS11", "CS15", "CS16", "CS17", "CS18", "CS21", "CS26"],
 "requiresMessage": ["CS03", "CS10", "CS21", "CS22", "CS26", "CS27"],
 "decides": {"CS02": (0, "result", {"VERIFIED": "verified", "NOT_VERIFIED": "not verified"}),
             "CS13": (2, "result", {"VALID": "valid", "NOT_VALID": "not valid"}),
             "CS15": (3, "remedy", {"REFUND": "refund", "ADJUST": "bill adjustment", "EXCHANGE": "exchange"}),
             "CS29": (5, "outcome", {"RESOLVED": "resolved", "REFUSED": "refused", "HELD": "held"})},
 "branch": {"CS21": "3:referral"},
 "people": {"r1": (REP, []), "r2": (REP, []), "r3": (REP, []), "r9": (REP, []), "s1": (SUPV, []), "s2": (SUPV, []),
            "dl1": (DLEAD, []), "dl2": (DLEAD, []), "cu-1": (CUST, []), "ag-5": (CUST, []), "cu-9": (CUST, [])},
 "dutyStates": {"G01": ["CONTACT_OPEN", "IDENTITY_VERIFIED", "IDENTITY_NOT_VERIFIED", "INFORMATION_GIVEN", "ORDER_ENTERED",
                        "ACCOUNT_CHANGED", "ACCOUNT_CHANGE_CHECKED", "OFFER_MADE", "REQUEST_REFUSED"],
                "G02": ["COVERAGE_REVIEWED", "CHARGE_DETERMINED", "PAYMENT_ATTEMPTED", "PAYMENT_SETTLED", "PAYMENT_FAILED", "BILLED_TO_ACCOUNT"],
                "G03": ["COMPLAINT_RECEIVED", "EXAMINED_VALID", "EXAMINED_NOT_VALID", "MERCHANDISE_COMPARED", "REMEDY_PROPOSED",
                        "REMEDY_APPROVED", "REMEDY_DECLINED", "REFUND_SENT", "REFUND_DONE", "BILL_ADJUSTED", "EXCHANGED", "REFERRED",
                        "REFERRAL_ACCEPTED", "REFERRAL_DECIDED", "EFFECT_CHECKED", "CUSTOMER_NOTIFIED"]},
 "dataObjects": [("Contact case", True, ["G01", "G03"], ["caseId", "contactId", "accountId", "owner", "callerResult", "status", "outcome", "heldReason"]),
                 ("Charge and payment ledger", True, ["G02"], ["amount", "currency", "priceRevision", "mode", "paymentKeys", "settled", "providerResults"]),
                 ("Complaint and remedy record", True, ["G03"], ["kind", "aboutStaffId", "result", "cause", "remedy", "approvedAmount", "decidedBy", "refundDone", "effectChecked"]),
                 ("Referral", True, ["G03"], ["leadId", "dept", "state", "acceptedBy", "result"])],
 "measures": [("complaints resolved with the customer told", "RESOLVED cases with a complaint and a current OUTCOME notice / RESOLVED cases with a complaint (at most 1)", "higher"),
              ("protected requests served to unverified callers", "orders, changes, payments, coverage answers or complaints on a case whose caller was not verified (target 0)", "lower"),
              ("payments with an unknown provider result at close", "cases closed with a payment or refund whose provider result was never recorded / cases closed (target 0 outside HELD)", "lower"),
              ("referrals decided by the department", "referrals with a department finding / referrals sent", "higher")],
 "boundaries": ["Public information is given to anyone; account, order, coverage, payment and complaint work happens only for a caller verified against the account (holder or registered agent).",
                "Money moves only within the price list, the charge, the approved remedy and the supervisor limit, against keys used once, and a case with an unknown provider result closes only HELD.",
                "The representative never verifies, decides or remedies their own account or a complaint that names them; a supervisor decides every remedy; an emergency call is open at all times."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: consumer protection, billing dispute, refund and data protection duties for a customer service "
                         "desk in Trinidad and Tobago (Consumer Protection and Safety Act Chap. 82:34, Data Protection Act 2011, "
                         "the Fair Trading Commission) are not confirmed from primary text here (D8); the identity check, the "
                         "supervisor remedy limit and the complaint referral routes are the provider's own policy until counsel "
                         "and the employer confirm them.")}
CSX["software"] = ["Customer complaint ticketing management software", "Customer service and support software", "Data entry software",
                   "Database software", "Customer account management software", "Adobe Acrobat"]
assemble(CSX, cs)
for _o in ["CS%02d" % i for i in range(2, 30)] + ["CS33"]:
    if _o in ("CS08", "CS11", "CS18"):
        continue
    for _g in NOT_PARTY:
        if _g not in CSX["guards"][_o]:
            CSX["guards"][_o].append(_g)
for _o in ["CS%02d" % i for i in range(2, 30)]:  # r2 (A1 CS-AC02): every representative op, the referral included
    if _o not in ("CS08", "CS11", "CS18") and NOT_NAMED not in CSX["guards"][_o]:
        CSX["guards"][_o].append(NOT_NAMED)
CSX["guards"]["CS32"] += NOT_PARTY  # r4 (A3 CS-AC02): the absence report changes who may act on the case
for _o in ("CS22", "CS31", "CS32", "CS33"):  # r3 (A2): supervisors and leads, the hand-over; r4 (A3): the absence report too
    CSX["guards"][_o].append(NOT_NAMED)
CSX["guards"]["CS33"] += ["$to!=@account.holderId", "$to nin @account.agents", "complaint.aboutStaffId! OR $to!=@complaint.aboutStaffId"]
CSX["guards"]["CS01"] = (["$actor in @staff.reps", cs.PRESENT, "$actor!=@account.holderId", "$actor nin @account.agents",
                          CANON1("case.id"), CANON1("case.contactId"), CANON1("account.id"), CANON1("account.holderId"),
                          f"account.ref{NE}", f"account.dob{NE}", CANON1("price.serviceId"), "price.currency in TTD|USD",
                          "account.currency in TTD|USD", CANON1("coverage.policyId"), CANON1("coverage.memberId"), CANON1("quality.contactId"),
                          ids("staff.reps"), ids("staff.supervisors"), ids("staff.all"), anylist("staff.absent"), anylist("account.agents"),
                          ids("account.purchasedItems"), ids("catalogue.topics"), ids("catalogue.items"), ids("catalogue.offers"),
                          anylist("marketing.optedIn"), ids("depts.leads"), "marketing.withdrawnIds! OR " + anylist("marketing.withdrawnIds")]
                         + real("price.amount", 0, 1000000) + real("price.revision", 1, 100000) + real("account.refundable", 0, 1000000)
                         + real("account.balance", 0, 1000000) + real("limits.supervisorRemedy", 0, 1000000)
                         + real("limits.referralAckMinutes", 1, 20160))
CSX["guards"]["CS01"] += cs.workflow_absent(CSX, "CS01", keep=("staff.absent", "marketing.withdrawnIds", "marketing.withdrawals"))
CSX["guards"]["CS01"] += ["marketing.withdrawals! OR marketing.withdrawals>=1"]
add_run_counters(CSX)

# ---- CS scenarios ----
CI = {"case": {"id": "cs-4101", "status": "NEW", "contactId": "cu-1"},
      "account": {"id": "acc-77", "holderId": "cu-1", "agents": ["ag-5"], "ref": "ACC-77", "dob": "1980-02-11",
                  "purchasedItems": ["ha-x2"], "refundable": 300, "balance": 180, "currency": "TTD"},
      "staff": {"reps": ["r1", "r2", "r3"], "supervisors": ["s1", "s2"], "all": ["r1", "r2", "r3", "r9", "s1", "s2"], "absent": []},
      "catalogue": {"topics": ["t-hours", "t-fees"], "items": ["ha-x2", "ha-y1"], "offers": ["of-care-plan"]},
      "price": {"serviceId": "svc-fit", "amount": 450, "currency": "TTD", "revision": 3},
      "coverage": {"policyId": "pol-55", "memberId": "cu-1"},
      "marketing": {"optedIn": ["cu-1"]}, "limits": {"supervisorRemedy": 1000, "referralAckMinutes": 1440},
      "depts": {"leads": ["dl1", "dl2"]}, "quality": {"contactId": "po1"}}
CAG = init_of(CI, case__contactId="ag-5")
COPEN = lambda by="r1": E("CS01", None, None, None, by)
CVER = lambda result="VERIFIED", caller="cu-1", ref="ACC-77", dob="1980-02-11", by="r1": E(
    "CS02", {"callerId": caller, "accountRef": ref, "dob": dob, "result": result}, None, None, by)
CINFO = lambda topic="t-hours", to="cu-1", by="r1": E("CS03", {"topicId": topic}, None, (to, "service information"), by)
CORD = lambda svc="svc-fit", item="ha-x2", by="r1": E("CS04", {"serviceId": svc, "itemId": item}, None, None, by)
CCHG = lambda kind="ADDRESS_CHANGE", by="r1": E("CS05", {"kind": kind, "formRef": "COA-18"}, None, None, by)
CPRICE = lambda amount=450, cur="TTD", mode="PAY_NOW", by="r1": E("CS06", {"amount": amount, "currency": cur, "mode": mode}, None, None, by)
CPAY = lambda amount=450, key="rcpt-1", cur="TTD", by="r1": E("CS07", {"amount": amount, "currency": cur, "key": key}, None, None, by)
CPRES = lambda key="rcpt-1", result="SETTLED", settled=450: E("CS08", {"key": key, "result": result, "settled": settled})
CCOV = lambda policy="pol-55", result="PARTIAL", by="r1": E("CS09", {"policyId": policy, "result": result}, None, None, by)
COFFER = lambda offer="of-care-plan", to="cu-1", by="r1": E("CS10", {"offerId": offer}, None, (to, "care plan offer"), by)
CWDR = lambda cust="cu-1", by="r2": E("CS11", {"customerId": cust}, None, None, by)
CCOMP = lambda kind="BILLING", about="none", by="r1": E("CS12", {"kind": kind, "aboutStaffId": about}, None, None, by)
CEXAM = lambda result="VALID", cause="BILLING_ERROR", by="r1": E("CS13", {"result": result, "cause": cause}, None, None, by)
CCMP = lambda item="ha-x2", matches=True, by="r1": E("CS14", {"itemId": item, "matches": matches, "returnInvoiceRef": "RTN-4"}, None, None, by)
CREM = lambda remedy="REFUND", amount=120, by="r1": E("CS15", {"remedy": remedy, "amount": amount}, None, None, by)
CDEC = lambda decision="APPROVED", by="s1": E("CS16", {"decision": decision}, ["remedy_decision"], None, by)
CREF = lambda amount=120, key="rf-1", cur="TTD", by="r1": E("CS17", {"amount": amount, "currency": cur, "key": key}, None, None, by)
CRRES = lambda key="rf-1", result="DONE", done=120: E("CS18", {"key": key, "result": result, "done": done})
CADJ = lambda amount=80, by="r1": E("CS19", {"amount": amount, "creditRef": "CN-9"}, None, None, by)
CEXCH = lambda item="ha-x2", by="r1": E("CS20", {"newItemId": item}, ["exchange_receipt"], None, by)
CREFER = lambda lead="dl1", to=None, by="r1": E("CS21", {"leadId": lead, "dept": "SERVICE_QUALITY"}, None, (to or lead, "referred grievance"), by)
CACC = lambda by="dl1", to="r1": E("CS22", None, None, (to, "referral accepted"), by)
CFIND = lambda result="UPHELD", by="dl1": E("CS23", {"result": result}, ["department_finding"], None, by)
CEFF = lambda by="r1": E("CS24", None, ["effect_check"], None, by)
CACHK = lambda by="r1": E("CS25", {"confirmRef": "ACK-COA-18"}, None, None, by)
CNOTE = lambda about="OUTCOME", to="cu-1", by="r1": E("CS26", {"about": about}, None, (to, "outcome of your request"), by)
CIMP = lambda area="BILLING_METHOD", by="r2": E("CS27", {"area": area}, None, ("po1", "improvement recommended"), by)
CRFS = lambda reason="NOT_VERIFIED", by="r1": E("CS28", {"reason": reason}, None, None, by)
CCLOSE = lambda outcome="RESOLVED", reason="NONE", by="r1": E("CS29", {"outcome": outcome, "reason": reason}, None, None, by)
CCALL = lambda by="r2": E("CS30", None, None, ("emergency services", "caller describes chest pain"), by)
CCLR = lambda by="s1": E("CS31", None, ["all_clear"], None, by)
CABS = lambda by="r2": E("CS32", None, None, (SUPV, "case owner absent"), by)
CHAND = lambda to="r3", by="s1": E("CS33", {"to": to}, None, None, by)
CLOSEDC = {"case.status": "CLOSED"}

C_ORDER = "S1-verified-order-coverage-charge-paid-in-two-parts-settled-offer-resolved"
C_UNVER = "S2-caller-not-verified-public-information-refused-and-told"
C_REFUND = "S3-billing-complaint-valid-refund-approved-provider-done-checked-told-improvement-resolved"
C_NOTVALID = "S4-complaint-not-valid-told-resolved"
C_EXCH = "S5-product-complaint-merchandise-compared-exchange-approved-signed-checked-resolved"
C_REFER = "S6-service-complaint-naming-staff-referred-accepted-upheld-bill-adjusted-checked-resolved"
C_AGENT = "S7-registered-agent-address-change-checked-told-resolved"
C_FAIL = "S8-payment-failed-held"
C_BILL = "S9-order-billed-to-account-information-resolved"
C_DECL = "S10-remedy-declined-by-supervisor-told-resolved"
C_EMERG = "S11-emergency-call-twice-all-clear-information-resolved"
C_ABS = "S12-owner-absent-reported-handed-over-new-owner-resolves"
C_WDR = "S13-offer-consent-withdrawn-before-open-no-offer-resolved"
C_NOTUP = "S14-referral-not-upheld-told-resolved"
C_RFAIL = "S15-refund-failed-then-resent-done-resolved"
C_INFO = "S16-information-only-call-resolved"
C_DISC = "S17-holder-discontinues-service-checked-told-resolved"
C_OFFERED = "S18-verified-caller-service-not-offered-refused"
C_REDO = "S19-remedy-declined-referred-upheld-re-proposed-approved-refunded-resolved"
C_REROUTE = "S20-referral-not-accepted-in-window-sent-to-another-lead-not-upheld-resolved"

_c1 = [COPEN(), CVER(), CINFO(), CORD(), CCOV(), CPRICE(), CPAY(200, "rcpt-1"), CPRES("rcpt-1", "SETTLED", 200), CPAY(250, "rcpt-2"),
       CPRES("rcpt-2", "SETTLED", 250), COFFER(), CNOTE(), CCLOSE()]
_c3 = [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("VALID", "BILLING_ERROR"), CREM("REFUND", 120), CDEC(), CREF(120), CRRES(),
       CEFF(), CNOTE(), CIMP(), CCLOSE()]
_c5 = [COPEN(), CVER(), CCOMP("PRODUCT"), CEXAM("VALID", "PRODUCT_DEFECT"), CCMP(), CREM("EXCHANGE", 0), CDEC(), CEXCH(), CEFF(),
       CNOTE(), CCLOSE()]
_c6 = [COPEN(), CVER(), CCOMP("SERVICE", "r2"), CEXAM("VALID", "SERVICE_FAULT"), CREFER(), CACC(), CFIND("UPHELD"), CREM("ADJUST", 80),
       CDEC(), CADJ(80), CEFF(), CNOTE(), CCLOSE()]
_c19 = [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("VALID", "BILLING_ERROR"), CREM("REFUND", 120), CDEC("DECLINED", "s1"), CREFER("dl1"),
        CACC(), CFIND("UPHELD"), CREM("REFUND", 120), CDEC("APPROVED", "s2"), CREF(120), CRRES(), CEFF(), CNOTE(), CCLOSE()]
_c15 = [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("VALID", "BILLING_ERROR"), CREM("REFUND", 120), CDEC(), CREF(120, "rf-1"),
        CRRES("rf-1", "FAILED", 0), CREF(120, "rf-2"), CRRES("rf-2", "DONE", 120), CEFF(), CNOTE(), CCLOSE()]
CSX["scenarios"] = [
 (C_ORDER, ["0:verified", "5:resolved"], None, CI, _c1, [(7, {"pay.settled": 200}), (9, {"pay.settled": 450})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "pay.settled": 450, "coverage.result": "PARTIAL", "sales.offerId": "of-care-plan"}),
  [("cu-1", "service information"), ("cu-1", "care plan offer"), ("cu-1", "outcome of your request")]),
 (C_UNVER, ["0:not verified", "5:refused"], None, CI,
  [COPEN(), CVER("NOT_VERIFIED", ref="ACC-70"), CINFO("t-fees"), CRFS("NOT_VERIFIED"), CNOTE("REFUSAL"), CCLOSE("REFUSED")],
  [(1, {"caller.result": "NOT_VERIFIED"}), (3, {"request.refused": "NOT_VERIFIED"})],
  dict(CLOSEDC, **{"case.outcome": "REFUSED", "notice.about": "REFUSAL"}), [("cu-1", "outcome of your request")]),
 (C_REFUND, ["0:verified", "2:valid", "3:refund", "5:resolved"], None, CI, _c3,
  [(5, {"remedy.state": "APPROVED"}), (7, {"refund.done": 120})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "refund.done": 120, "effect.remedyKind": "REFUND", "improve.area": "BILLING_METHOD"}),
  [("cu-1", "outcome of your request"), ("po1", "improvement recommended")]),
 (C_NOTVALID, ["0:verified", "2:not valid", "5:resolved"], None, CI,
  [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("NOT_VALID", "WEATHER_OR_USAGE"), CNOTE(), CCLOSE()],
  [(3, {"complaint.result": "NOT_VALID"})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "complaint.cause": "WEATHER_OR_USAGE"}),
  [("cu-1", "outcome of your request")]),
 (C_EXCH, ["0:verified", "2:valid", "3:exchange", "5:resolved"], None, CI, _c5,
  [(4, {"returns.matches": True}), (7, {"exchange.newItemId": "ha-x2"})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "effect.remedyKind": "EXCHANGE"}), [("cu-1", "outcome of your request")]),
 (C_REFER, ["0:verified", "2:valid", "3:referral", "3:bill adjustment", "5:resolved"], None, CI, timed(_c6),
  [(4, {"referral.state": "SENT"}), (6, {"referral.result": "UPHELD"}), (9, {"adjust.amount": 80})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "referral.state": "DECIDED", "effect.remedyKind": "ADJUST"}),
  [("dl1", "referred grievance"), ("r1", "referral accepted"), ("cu-1", "outcome of your request")]),
 (C_AGENT, ["0:verified", "5:resolved"], None, CAG,
  [COPEN(), CVER(caller="ag-5"), CCHG(), CACHK(), CNOTE(to="ag-5"), CCLOSE()],
  [(2, {"account.change": "ADDRESS_CHANGE"}), (3, {"effect.accountChange": "ADDRESS_CHANGE"})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "caller.id": "ag-5"}), [("ag-5", "outcome of your request")]),
 (C_FAIL, ["0:verified", "5:held"], None, CI,
  [COPEN(), CVER(), CORD(), CPRICE(), CPAY(450, "rcpt-1"), CPRES("rcpt-1", "FAILED", 0), CCLOSE("HELD", "PAYMENT_FAILED")],
  [(5, {"pay.lastResult": "FAILED", "pay.settled": 0})], dict(CLOSEDC, **{"case.outcome": "HELD", "case.heldReason": "PAYMENT_FAILED"}), []),
 (C_BILL, ["0:verified", "5:resolved"], None, CI,
  [COPEN(), CVER(), CORD(), CPRICE(mode="BILL_ACCOUNT"), CCLOSE()], [(3, {"charge.mode": "BILL_ACCOUNT"})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "pay.no": 0}), []),
 (C_DECL, ["0:verified", "2:valid", "3:refund", "5:resolved"], None, CI,
  [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("VALID", "BILLING_ERROR"), CREM("REFUND", 300), CDEC("DECLINED", "s2"), CNOTE(), CCLOSE()],
  [(5, {"remedy.state": "DECLINED"})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "remedy.state": "DECLINED"}),
  [("cu-1", "outcome of your request")]),
 (C_EMERG, ["5:resolved"], None, CI,
  timed([CCALL("r2"), COPEN(), CCALL("r3"), CCLR(), CINFO(), CCLOSE()]),
  [(2, {"emergency.calls": 2}), (3, {"emergency.active": False})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "emergency.calls": 2}),
  [("emergency services", "caller describes chest pain"), ("cu-1", "service information")]),
 (C_ABS, ["0:verified", "2:not valid", "5:resolved"], None, CI,
  [COPEN(), CVER(), CABS("r2"), CHAND("r3"), CCOMP("BILLING", by="r3"), CEXAM("NOT_VALID", "NO_FAULT", "r3"), CNOTE(by="r3"),
   CCLOSE(by="r3")],
  [(2, {"staff.absent": ["r1"]}), (3, {"case.owner": "r3"})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "case.closedBy": "r3"}),
  [(SUPV, "case owner absent"), ("cu-1", "outcome of your request")]),
 (C_WDR, ["0:verified", "5:resolved"], None, CI,
  [CWDR("cu-1", "r2"), COPEN(), CVER(), CINFO(), CCLOSE()], [(0, {"marketing.withdrawnIds": ["cu-1"]})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "marketing.withdrawals": 1}), [("cu-1", "service information")]),
 (C_NOTUP, ["0:verified", "2:valid", "3:referral", "5:resolved"], None, CI,
  timed([COPEN(), CVER(), CCOMP("SERVICE"), CEXAM("VALID", "SERVICE_FAULT"), CREFER("dl2"), CACC("dl2"), CFIND("NOT_UPHELD", "dl2"), CNOTE(),
         CCLOSE()]),
  [(6, {"referral.result": "NOT_UPHELD"})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "referral.state": "DECIDED"}),
  [("dl2", "referred grievance"), ("cu-1", "outcome of your request")]),
 (C_RFAIL, ["0:verified", "2:valid", "3:refund", "5:resolved"], None, CI, _c15,
  [(7, {"refund.lastResult": "FAILED", "refund.done": 0}), (9, {"refund.done": 120})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "refund.no": 2}), [("cu-1", "outcome of your request")]),
 (C_INFO, ["5:resolved"], None, CI, [COPEN(), CINFO(), CINFO("t-fees"), CCLOSE()], [(2, {"info.count": 2})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "info.topics": ["t-hours", "t-fees"]}), [("cu-1", "service information")]),
 (C_DISC, ["0:verified", "5:resolved"], None, CI,
  [COPEN(), CVER(), CCHG("DISCONTINUE"), CACHK(), CNOTE(), CCLOSE()], [(2, {"account.change": "DISCONTINUE"})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "effect.accountChange": "DISCONTINUE"}), [("cu-1", "outcome of your request")]),
 (C_REDO, ["0:verified", "2:valid", "3:refund", "3:referral", "5:resolved"], None, CI, timed(_c19),
  [(5, {"remedy.state": "DECLINED"}), (9, {"remedy.no": 2, "remedy.state": "PROPOSED"}), (10, {"remedy.state": "APPROVED"})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "remedy.decisions": ["DECLINED", "APPROVED"], "remedy.deciders": ["s1", "s2"]}),
  [("dl1", "referred grievance"), ("cu-1", "outcome of your request")]),
 (C_REROUTE, ["0:verified", "2:valid", "3:referral", "5:resolved"], None, CI,
  timed([COPEN(), CVER(), CCOMP("SERVICE"), CEXAM("VALID", "SERVICE_FAULT"), CREFER("dl1"), E("CS21", {"leadId": "dl2", "dept": "SERVICE_QUALITY"}, None, ("dl2", "referred grievance"), "r1", 1446),
         CACC("dl2"), CFIND("NOT_UPHELD", "dl2"), CNOTE(), CCLOSE()]),
  [(4, {"referral.leadId": "dl1"}), (5, {"referral.leadId": "dl2", "referral.log": ["dl1", "dl2"]})],
  dict(CLOSEDC, **{"case.outcome": "RESOLVED", "referral.result": "NOT_UPHELD"}), [("dl1", "referred grievance"), ("dl2", "referred grievance")]),
 (C_OFFERED, ["0:verified", "5:refused"], None, CI,
  [COPEN(), CVER(), CRFS("NOT_OFFERED"), CNOTE("REFUSAL"), CCLOSE("REFUSED")], [(2, {"request.refused": "NOT_OFFERED"})],
  dict(CLOSEDC, **{"case.outcome": "REFUSED"}), [("cu-1", "outcome of your request")]),
]

# ---- CS negatives ----
CSX["negatives"] = []
cneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(CSX, nid, base, k, mut, cls, forbid)
ck = lambda sid, op, n=0: k_of(CSX, sid, op, n)
for nid, init in [("price-as-text", {"price.amount": "450"}), ("price-boolean", {"price.amount": True}),
                  ("price-absurd", {"price.amount": 1e12}), ("price-missing", {"price.amount": DROP}),
                  ("remedy-limit-as-text", {"limits.supervisorRemedy": "1000"}), ("refundable-negative", {"account.refundable": -5}),
                  ("balance-missing", {"account.balance": DROP}), ("revision-zero", {"price.revision": 0}),
                  ("reps-as-text", {"staff.reps": "r1 r2"}), ("reps-empty", {"staff.reps": []}), ("reps-of-numbers", {"staff.reps": [1, 2]}),
                  ("supervisors-as-dict", {"staff.supervisors": {"s1": True}}), ("absent-list-as-text", {"staff.absent": "r9"}),
                  ("agents-as-text", {"account.agents": "ag-5"}), ("items-as-text", {"catalogue.items": "ha-x2"}),
                  ("leads-empty", {"depts.leads": []}), ("holder-blank", {"account.holderId": ""}), ("holder-capitalised", {"account.holderId": "CU-1"}),
                  ("contact-missing", {"case.contactId": DROP}), ("currency-unknown", {"price.currency": "XXX"}),
                  ("account-ref-empty", {"account.ref": ""}), ("dob-number", {"account.dob": 19800211}),
                  ("withdrawn-list-as-text", {"marketing.withdrawnIds": "cu-1"}),
                  ("caller-verified-carried-in", {"caller.result": "VERIFIED", "caller.id": "cu-1"}),
                  ("remedy-approved-carried-in", {"remedy.state": "APPROVED", "remedy.kind": "REFUND", "remedy.approvedAmount": 300}),
                  ("refund-done-carried-in", {"effect.remedyKind": "REFUND"}), ("referral-decided-carried-in", {"referral.state": "DECIDED"}),
                  ("notice-log-carried-in", {"notice.log": ["OUTCOME"]}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("withdrawals-without-list", {"marketing.withdrawals": 0})]:
    cneg(f"N-CS-CS01-setup-{nid}", C_ORDER, 0, {"init": init}, "GUARD")
cneg("N-CS-CS01-opened-by-unrostered-rep", C_ORDER, 0, {"by": "r9"}, "GUARD")
cneg("N-CS-CS01-opened-by-absent-rep", C_ORDER, 0, {"init": {"staff.absent": ["r1"]}}, "GUARD")
cneg("N-CS-CS01-opened-by-supervisor", C_ORDER, 0, {"by": "s1"}, "ACTOR")
cneg("N-CS-CS01-opened-by-account-agent (self-dealing)", C_ORDER, 0, {"init": {"account.agents": ["r1"]}}, "GUARD")
k1 = lambda op, n=0: ck(C_ORDER, op, n)
# identity (reversal A009 NC-UNVERIFIED-ACCOUNT-DOCUMENTS)
cneg("N-CS-CS02-verified-with-wrong-account-reference", C_ORDER, k1("CS02"), {"params": {"accountRef": "ACC-70"}}, "GUARD")
cneg("N-CS-CS02-verified-with-wrong-date-of-birth", C_ORDER, k1("CS02"), {"params": {"dob": "1981-02-11"}}, "GUARD")
cneg("N-CS-CS02-caller-not-the-person-on-the-line", C_ORDER, k1("CS02"), {"params": {"callerId": "ag-5"}}, "GUARD")
cneg("N-CS-CS02-verified-caller-neither-holder-nor-agent", C_ORDER, k1("CS02"), {"init": {"case.contactId": "cu-9"}, "params": {"callerId": "cu-9"}}, "GUARD")
cneg("N-CS-CS02-rep-verifies-own-account (self-dealing)", C_ORDER, k1("CS02"),
     {"init": {"account.holderId": "r3", "case.contactId": "r3", "coverage.memberId": "r3", "marketing.optedIn": ["r3"]},
      "insert": CABS("r2"), "by": "r3", "params": {"callerId": "r3"}}, "GUARD")
cneg("N-CS-CS02-by-unassigned-colleague", C_ORDER, k1("CS02"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS02-verify-twice", C_ORDER, k1("CS03"), {"event": CVER()}, "REPEAT")
cneg("N-CS-CS03-topic-not-published", C_ORDER, k1("CS03"), {"params": {"topicId": "t-salaries"}}, "GUARD")
cneg("N-CS-CS03-information-to-another-recipient", C_ORDER, k1("CS03"), {"event": CINFO(to="cu-9")}, "COMM")
cneg("N-CS-CS03-silent-information", C_ORDER, k1("CS03"), {"event": E("CS03", {"topicId": "t-hours"}, None, None, "r1")}, "COMM")
cneg("N-CS-CS03-by-absent-owner", C_ORDER, k1("CS03"), {"insert": CABS("r2")}, "GUARD")
ku = lambda op, n=0: ck(C_UNVER, op, n)
cneg("N-CS-CS04-order-for-unverified-caller (A009)", C_UNVER, ku("CS28"), {"event": CORD()}, "GUARD")
cneg("N-CS-CS04-order-before-verification (A009)", C_ORDER, k1("CS02"), {"event": CORD()}, "GUARD")
cneg("N-CS-CS04-unpriced-service", C_ORDER, k1("CS04"), {"params": {"serviceId": "svc-other"}}, "GUARD")
cneg("N-CS-CS04-item-not-on-catalogue", C_ORDER, k1("CS04"), {"params": {"itemId": "ha-zz"}}, "GUARD")
cneg("N-CS-CS04-by-unassigned-colleague", C_ORDER, k1("CS04"), {"by": "r3"}, "GUARD")
ka = lambda op, n=0: ck(C_AGENT, op, n)
cneg("N-CS-CS05-agent-discontinues-holder-service", C_AGENT, ka("CS05"), {"params": {"kind": "DISCONTINUE"}}, "GUARD")
cneg("N-CS-CS05-account-change-for-unverified-caller (A009)", C_UNVER, ku("CS03"), {"event": CCHG()}, "GUARD")
cneg("N-CS-CS05-account-change-after-refusal", C_OFFERED, ck(C_OFFERED, "CS26"), {"event": CCHG()}, "GUARD")
cneg("N-CS-CS05-by-absent-owner", C_AGENT, ka("CS05"), {"insert": CABS("r2")}, "GUARD")
cneg("N-CS-CS06-charge-off-price-list (A009 NC-REFUND-WITHOUT-LIMIT class)", C_ORDER, k1("CS06"), {"params": {"amount": 300}}, "GUARD")
cneg("N-CS-CS06-charge-in-other-currency", C_ORDER, k1("CS06"), {"params": {"currency": "USD"}}, "GUARD")
cneg("N-CS-CS06-charge-without-order", C_ORDER, k1("CS04"), {"event": CPRICE()}, "GUARD")
cneg("N-CS-CS06-by-unassigned-colleague", C_ORDER, k1("CS06"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS07-payment-over-charge (A009)", C_ORDER, k1("CS07"), {"params": {"amount": 451}}, "GUARD")
cneg("N-CS-CS07-second-part-over-remaining", C_ORDER, k1("CS07", 1), {"params": {"amount": 251}}, "GUARD")
cneg("N-CS-CS07-replayed-receipt-key (A009 replayed charge)", C_ORDER, k1("CS07", 1), {"params": {"key": "rcpt-1"}}, "GUARD")
cneg("N-CS-CS07-second-part-before-provider-result (A009 unknown external effect)", C_ORDER, k1("CS08"), {"event": CPAY(250, "rcpt-2")}, "GUARD")
cneg("N-CS-CS07-wrong-currency", C_ORDER, k1("CS07"), {"params": {"currency": "USD"}}, "GUARD")
cneg("N-CS-CS07-payment-on-billed-charge", C_BILL, ck(C_BILL, "CS29"), {"event": CPAY(450, "rcpt-1")}, "GUARD")
cneg("N-CS-CS07-amount-as-text", C_ORDER, k1("CS07"), {"params": {"amount": "200"}}, "PARAM")
cneg("N-CS-CS07-by-absent-owner", C_ORDER, k1("CS07"), {"insert": CABS("r2")}, "GUARD")
cneg("N-CS-CS08-result-for-another-receipt", C_ORDER, k1("CS08"), {"params": {"key": "rcpt-9"}}, "GUARD")
cneg("N-CS-CS08-settled-more-than-attempt", C_ORDER, k1("CS08"), {"params": {"settled": 450}}, "GUARD")
cneg("N-CS-CS08-failed-adds-money", C_ORDER, k1("CS08"), {"params": {"result": "FAILED", "settled": 200}}, "GUARD")
cneg("N-CS-CS08-result-twice", C_ORDER, k1("CS07", 1), {"event": CPRES("rcpt-1", "SETTLED", 200)}, "GUARD")
cneg("N-CS-CS09-coverage-for-other-member (privacy)", C_ORDER, k1("CS09"), {"init": {"coverage.memberId": "cu-9"}}, "GUARD")
cneg("N-CS-CS09-coverage-after-refusal", C_OFFERED, ck(C_OFFERED, "CS26"), {"event": CCOV()}, "GUARD")
cneg("N-CS-CS09-coverage-wrong-policy", C_ORDER, k1("CS09"), {"params": {"policyId": "pol-99"}}, "GUARD")
cneg("N-CS-CS09-coverage-for-unverified-caller (A009)", C_UNVER, ku("CS03"), {"event": CCOV()}, "GUARD")
cneg("N-CS-CS09-by-unassigned-colleague", C_ORDER, k1("CS09"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS10-offer-to-agent", C_AGENT, ka("CS05"), {"event": COFFER(to="cu-1")}, "GUARD")
cneg("N-CS-CS10-offer-without-opt-in", C_ORDER, k1("CS10"), {"init": {"marketing.optedIn": []}}, "GUARD")
cneg("N-CS-CS10-offer-after-withdrawal", C_WDR, ck(C_WDR, "CS03"), {"event": COFFER()}, "GUARD")
cneg("N-CS-CS10-offer-not-published", C_ORDER, k1("CS10"), {"params": {"offerId": "of-secret"}}, "GUARD")
cneg("N-CS-CS10-offer-to-another-recipient", C_ORDER, k1("CS10"), {"event": COFFER(to="cu-9")}, "COMM")
cneg("N-CS-CS11-rep-withdraws-for-self", C_WDR, 0, {"params": {"customerId": "r2"}}, "GUARD")
cneg("N-CS-CS11-by-absent-rep", C_WDR, 0, {"init": {"staff.absent": ["r2"]}}, "GUARD")
cneg("N-CS-CS11-after-close", C_WDR, len(scen(CSX, C_WDR)[4]), {"event": CWDR()}, "PRE")
k3 = lambda op, n=0: ck(C_REFUND, op, n)
cneg("N-CS-CS12-complaint-from-unverified-caller (A009)", C_UNVER, ku("CS03"), {"event": CCOMP()}, "GUARD")
cneg("N-CS-CS12-named-staff-takes-own-complaint", C_REFUND, k3("CS12"), {"params": {"aboutStaffId": "r1"}}, "GUARD")
cneg("N-CS-CS12-named-person-not-staff", C_REFUND, k3("CS12"), {"params": {"aboutStaffId": "x9"}}, "GUARD")
cneg("N-CS-CS12-by-unassigned-colleague", C_REFUND, k3("CS12"), {"by": "r2"}, "GUARD")
k6 = lambda op, n=0: ck(C_REFER, op, n)
cneg("N-CS-CS13-named-staff-examines-as-cover", C_REFER, k6("CS13"), {"insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-CS-CS13-valid-with-no-fault-cause", C_REFUND, k3("CS13"), {"params": {"cause": "NO_FAULT"}}, "GUARD")
cneg("N-CS-CS13-not-valid-with-fault-cause", C_REFUND, k3("CS13"), {"params": {"result": "NOT_VALID"}}, "GUARD")
cneg("N-CS-CS13-examine-without-complaint", C_ORDER, k1("CS03"), {"event": CEXAM()}, "GUARD")
cneg("N-CS-CS13-by-absent-owner", C_REFUND, k3("CS13"), {"insert": CABS("r2")}, "GUARD")
k5 = lambda op, n=0: ck(C_EXCH, op, n)
cneg("N-CS-CS14-item-not-bought-on-account", C_EXCH, k5("CS14"), {"params": {"itemId": "ha-y1"}}, "GUARD")
cneg("N-CS-CS14-compare-on-billing-complaint", C_REFUND, k3("CS15"), {"event": CCMP()}, "GUARD")
cneg("N-CS-CS14-by-unassigned-colleague", C_EXCH, k5("CS14"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS15-refund-over-refundable (A009 NC-REFUND-WITHOUT-LIMIT)", C_REFUND, k3("CS15"), {"params": {"amount": 301}}, "GUARD")
cneg("N-CS-CS15-adjustment-over-balance", C_REFER, k6("CS15"), {"params": {"amount": 181}}, "GUARD")
cneg("N-CS-CS15-exchange-of-unmatched-merchandise", C_EXCH, k5("CS15"), {"before": {k5("CS14"): {"params": {"matches": False}}}}, "GUARD")
cneg("N-CS-CS15-exchange-with-money", C_EXCH, k5("CS15"), {"params": {"amount": 50}}, "GUARD")
cneg("N-CS-CS15-remedy-on-not-valid-complaint", C_NOTVALID, ck(C_NOTVALID, "CS26"), {"event": CREM()}, "GUARD")
cneg("N-CS-CS15-remedy-while-referral-open", C_REFER, k6("CS22"), {"event": CREM("ADJUST", 80)}, "GUARD")
cneg("N-CS-CS15-remedy-after-not-upheld", C_NOTUP, ck(C_NOTUP, "CS26"), {"event": CREM("ADJUST", 80)}, "GUARD")
cneg("N-CS-CS15-zero-refund", C_REFUND, k3("CS15"), {"params": {"amount": 0}}, "GUARD")
cneg("N-CS-CS15-by-unassigned-colleague", C_REFUND, k3("CS15"), {"by": "r3"}, "GUARD")
cneg("N-CS-CS16-rep-approves-own-remedy (A009)", C_REFUND, k3("CS16"), {"by": "r1", "att": {"remedy_decision": {"by": "r1"}}}, "ACTOR")
cneg("N-CS-CS16-supervisor-is-account-holder (self-dealing)", C_REFUND, k3("CS16"),
     {"init": {"account.holderId": "s1", "case.contactId": "s1", "coverage.memberId": "s1"}, "before": {k3("CS02"): {"params": {"callerId": "s1"}}}}, "GUARD")
cneg("N-CS-CS16-supervisor-is-agent (self-dealing)", C_REFUND, k3("CS16"), {"init": {"account.agents": ["ag-5", "s1"]}}, "GUARD")
cneg("N-CS-CS16-approval-over-supervisor-limit (A009)", C_REFUND, k3("CS16"), {"init": {"limits.supervisorRemedy": 100}}, "GUARD")
cneg("N-CS-CS16-approval-unsigned", C_REFUND, k3("CS16"), {"att": {"remedy_decision": None}}, "ATTEST")
cneg("N-CS-CS16-approval-bound-to-another-amount", C_REFUND, k3("CS16"),
     {"att": {"remedy_decision": {"bind": {"case.id": "cs-4101", "remedy.no": 1, "remedy.kind": "REFUND", "remedy.amount": 300}}}}, "ATTEST")
cneg("N-CS-CS16-approval-bound-to-another-proposal", C_REFUND, k3("CS16"),
     {"att": {"remedy_decision": {"bind": {"case.id": "cs-4101", "remedy.no": 2, "remedy.kind": "REFUND", "remedy.amount": 120}}}}, "ATTEST")
cneg("N-CS-CS16-approval-by-absent-supervisor", C_REFUND, k3("CS16"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
cneg("N-CS-CS16-approval-before-proposal", C_REFUND, k3("CS15"), {"event": CDEC()}, "GUARD")
cneg("N-CS-CS16-redecide", C_REFUND, k3("CS17"), {"event": CDEC("DECLINED", "s2")}, "GUARD")
kr9 = lambda op, n=0: ck(C_REDO, op, n)
cneg("N-CS-CS15-re-proposed-after-decline-without-referral (laundering)", C_DECL, ck(C_DECL, "CS26"), {"event": CREM("REFUND", 100)}, "GUARD")
cneg("N-CS-CS15-re-proposed-while-referral-open (laundering)", C_REDO, kr9("CS22"), {"event": CREM("REFUND", 100)}, "GUARD")
cneg("N-CS-CS15-third-proposal-after-second-decline (laundering)", C_REDO, kr9("CS17"),
     {"before": {kr9("CS16", 1): {"params": {"decision": "DECLINED"}}}, "event": CREM("REFUND", 100)}, "GUARD")
cneg("N-CS-CS15-re-proposal-over-pending-remedy", C_REDO, kr9("CS16", 1), {"event": CREM("REFUND", 100)}, "GUARD")
cneg("N-CS-CS29-resolved-with-upheld-referral-remedy-declined", C_REDO, kr9("CS17"),
     {"before": {kr9("CS16", 1): {"params": {"decision": "DECLINED"}}}, "event": CCLOSE()}, "GUARD")
cneg("N-CS-CS21-referral-to-account-agent (self-dealing)", C_REFER, k6("CS21"), {"init": {"depts.leads": ["dl1", "ag-5"]}, "event": CREFER("ag-5")}, "GUARD")
cneg("N-CS-CS17-cover-colleague-who-is-agent-refunds (self-dealing)", C_REFUND, k3("CS17"),
     {"init": {"account.agents": ["ag-5", "r2"]}, "insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-CS-CS33-handover-to-account-agent (self-dealing)", C_ABS, ck(C_ABS, "CS33"),
     {"init": {"account.agents": ["ag-5", "r3"]}}, "GUARD")
cneg("N-CS-CS33-handover-to-named-staff", C_REFER, k6("CS13"), {"event": CHAND("r2")}, "GUARD")
cneg("N-CS-CS17-refund-over-approved (A009)", C_REFUND, k3("CS17"), {"params": {"amount": 121}}, "GUARD")
cneg("N-CS-CS17-refund-before-approval (A009)", C_REFUND, k3("CS16"), {"event": CREF()}, "GUARD")
cneg("N-CS-CS17-refund-after-decline", C_DECL, ck(C_DECL, "CS26"), {"event": CREF()}, "GUARD")
cneg("N-CS-CS17-refund-wrong-currency", C_REFUND, k3("CS17"), {"params": {"currency": "USD"}}, "GUARD")
kf = lambda op, n=0: ck(C_RFAIL, op, n)
cneg("N-CS-CS17-replayed-refund-reference", C_RFAIL, kf("CS17", 1), {"params": {"key": "rf-1"}}, "GUARD")
cneg("N-CS-CS17-second-refund-before-provider-result (unknown external effect)", C_RFAIL, kf("CS18"), {"event": CREF(120, "rf-2")}, "GUARD")
cneg("N-CS-CS17-refund-again-after-done", C_REFUND, k3("CS24"), {"event": CREF(1, "rf-7")}, "GUARD")
cneg("N-CS-CS17-by-absent-owner", C_REFUND, k3("CS17"), {"insert": CABS("r2")}, "GUARD")
cneg("N-CS-CS18-result-for-another-reference", C_REFUND, k3("CS18"), {"params": {"key": "rf-9"}}, "GUARD")
cneg("N-CS-CS18-done-more-than-sent", C_REFUND, k3("CS18"), {"params": {"done": 300}}, "GUARD")
cneg("N-CS-CS18-failed-counts-as-done", C_RFAIL, kf("CS18"), {"params": {"done": 120}}, "GUARD")
cneg("N-CS-CS18-result-twice", C_REFUND, k3("CS24"), {"event": CRRES()}, "GUARD")
cneg("N-CS-CS19-adjust-other-amount", C_REFER, k6("CS19"), {"params": {"amount": 90}}, "GUARD")
cneg("N-CS-CS19-adjust-on-refund-remedy", C_REFUND, k3("CS17"), {"event": CADJ(120)}, "GUARD")
cneg("N-CS-CS19-by-unassigned-colleague", C_REFER, k6("CS19"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS20-exchange-receipt-unsigned", C_EXCH, k5("CS20"), {"att": {"exchange_receipt": None}}, "ATTEST")
cneg("N-CS-CS20-receipt-signed-by-another-customer", C_EXCH, k5("CS20"), {"att": {"exchange_receipt": {"by": "cu-9"}}}, "ATTEST")
cneg("N-CS-CS20-receipt-bound-to-another-item", C_EXCH, k5("CS20"), {"att": {"exchange_receipt": {"bind": {"case.id": "cs-4101", "returns.itemId": "ha-y1"}}}}, "ATTEST")
cneg("N-CS-CS20-exchange-before-approval", C_EXCH, k5("CS16"), {"event": CEXCH()}, "GUARD")
cneg("N-CS-CS20-replacement-not-on-catalogue", C_EXCH, k5("CS20"), {"params": {"newItemId": "ha-zz"}}, "GUARD")
cneg("N-CS-CS20-exchange-during-emergency", C_EXCH, k5("CS20"), {"insert": CCALL("r3")}, "GUARD")
cneg("N-CS-CS20-by-unassigned-colleague", C_EXCH, k5("CS20"), {"by": "r2", "att": {"exchange_receipt": {"by": "cu-1"}}}, "GUARD")
kq = lambda op, n=0: ck(C_REROUTE, op, n)
cneg("N-CS-CS21-rerouted-before-acceptance-window", C_REROUTE, kq("CS21", 1), {"event": E("CS21", {"leadId": "dl2", "dept": "SERVICE_QUALITY"}, None, ("dl2", "referred grievance"), "r1", 1444)}, "GUARD")
cneg("N-CS-CS21-rerouted-to-the-same-lead", C_REROUTE, kq("CS21", 1), {"params": {"leadId": "dl1"}, "event": E("CS21", {"leadId": "dl1", "dept": "SERVICE_QUALITY"}, None, ("dl1", "referred grievance"), "r1", 1446)}, "GUARD")
cneg("N-CS-CS21-rerouted-after-acceptance", C_REFER, k6("CS23"), {"event": E("CS21", {"leadId": "dl2", "dept": "SERVICE_QUALITY"}, None, ("dl2", "referred grievance"), "r1", 9000)}, "GUARD")
cneg("N-CS-CS22-first-lead-accepts-after-reroute", C_REROUTE, kq("CS22"), {"by": "dl1", "event": CACC("dl1")}, "GUARD")
cneg("N-CS-CS21-referral-to-case-owner", C_REFER, k6("CS21"), {"init": {"depts.leads": ["dl1", "r1"]}, "event": CREFER("r1")}, "GUARD")
cneg("N-CS-CS21-referral-without-time", C_REFER, k6("CS21"), {"event": CREFER()}, None)
cneg("N-CS-CS21-referral-to-named-staff", C_REFER, k6("CS21"), {"init": {"depts.leads": ["dl1", "r2"]}, "event": CREFER("r2")}, "GUARD")
cneg("N-CS-CS21-referral-to-non-designated-lead", C_REFER, k6("CS21"), {"event": CREFER("dl9")}, "GUARD")
cneg("N-CS-CS21-referral-message-to-another-lead", C_REFER, k6("CS21"), {"event": CREFER("dl1", to="dl2")}, "COMM")
cneg("N-CS-CS21-referral-to-absent-lead", C_REFER, k6("CS21"), {"init": {"staff.absent": ["dl1"]}}, "GUARD")
cneg("N-CS-CS21-referral-of-not-valid-complaint", C_NOTVALID, ck(C_NOTVALID, "CS26"), {"event": CREFER()}, "GUARD")
cneg("N-CS-CS21-referral-after-remedy-proposed", C_REFUND, k3("CS16"), {"event": CREFER()}, "GUARD")
cneg("N-CS-CS22-accepted-by-another-lead", C_REFER, k6("CS22"), {"by": "dl2"}, "GUARD")
cneg("N-CS-CS23-finding-by-another-lead", C_REFER, k6("CS23"), {"by": "dl2", "att": {"department_finding": {"by": "dl2"}}}, "GUARD")
cneg("N-CS-CS23-finding-before-acceptance", C_REFER, k6("CS22"), {"event": CFIND()}, "GUARD")
cneg("N-CS-CS23-finding-unsigned", C_REFER, k6("CS23"), {"att": {"department_finding": None}}, "ATTEST")
cneg("N-CS-CS23-finding-bound-to-another-lead", C_REFER, k6("CS23"), {"att": {"department_finding": {"bind": {"case.id": "cs-4101", "referral.leadId": "dl2"}}}}, "ATTEST")
cneg("N-CS-CS24-effect-checked-before-refund-done (A009 NC-CLOSE-WITHOUT-VERIFY-NOTIFY)", C_REFUND, k3("CS17"), {"event": CEFF()}, "GUARD")
cneg("N-CS-CS24-effect-checked-after-failed-refund", C_RFAIL, kf("CS17", 1), {"event": CEFF()}, "GUARD")
cneg("N-CS-CS24-effect-before-adjustment", C_REFER, k6("CS19"), {"event": CEFF()}, "GUARD")
cneg("N-CS-CS24-effect-check-unsigned", C_REFUND, k3("CS24"), {"att": {"effect_check": None}}, "ATTEST")
cneg("N-CS-CS24-by-unassigned-colleague", C_REFUND, k3("CS24"), {"by": "r2", "att": {"effect_check": {"by": "r2"}}}, "GUARD")
cneg("N-CS-CS25-check-without-change", C_ORDER, k1("CS03"), {"event": CACHK()}, "GUARD")
cneg("N-CS-CS25-by-unassigned-colleague", C_AGENT, ka("CS25"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS26-outcome-before-effect-checked (A009)", C_REFUND, k3("CS24"), {"event": CNOTE()}, "GUARD")
cneg("N-CS-CS26-outcome-before-examination", C_REFUND, k3("CS13"), {"event": CNOTE()}, "GUARD")
cneg("N-CS-CS26-outcome-while-referral-open", C_REFER, k6("CS23"), {"event": CNOTE()}, "GUARD")
cneg("N-CS-CS26-outcome-to-unverified-caller", C_UNVER, ku("CS28"), {"event": CNOTE()}, "GUARD")
cneg("N-CS-CS26-outcome-to-another-recipient", C_REFUND, k3("CS26"), {"event": CNOTE(to="cu-9")}, "COMM")
cneg("N-CS-CS26-refusal-notice-without-refusal", C_ORDER, k1("CS03"), {"event": CNOTE("REFUSAL")}, "GUARD")
cneg("N-CS-CS26-outcome-while-remedy-undecided", C_REFUND, k3("CS16"), {"event": CNOTE()}, "GUARD")
cneg("N-CS-CS27-improvement-without-fault", C_NOTVALID, ck(C_NOTVALID, "CS26"), {"event": CIMP()}, "GUARD")
cneg("N-CS-CS27-improvement-to-another-recipient", C_REFUND, k3("CS27"), {"event": E("CS27", {"area": "BILLING_METHOD"}, None, ("cu-1", "improvement recommended"), "r2")}, "COMM")
cneg("N-CS-CS27-by-unrostered-rep", C_REFUND, k3("CS27"), {"by": "r9"}, "GUARD")
cneg("N-CS-CS28-not-verified-refusal-of-verified-caller", C_ORDER, k1("CS03"), {"event": CRFS("NOT_VERIFIED")}, "GUARD")
cneg("N-CS-CS28-not-offered-after-order", C_ORDER, k1("CS06"), {"event": CRFS("NOT_OFFERED")}, "GUARD")
cneg("N-CS-CS28-refuse-a-complaint", C_REFUND, k3("CS13"), {"event": CRFS("NOT_OFFERED")}, "GUARD")
cneg("N-CS-CS28-by-unassigned-colleague", C_UNVER, ku("CS28"), {"by": "r2"}, "GUARD")
# closure (A009 NC-CLOSE-WITHOUT-VERIFY-NOTIFY, unknown external effect)
cneg("N-CS-CS29-resolved-without-effect-check-and-notice (A009)", C_REFUND, k3("CS24"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-without-notice (A009)", C_REFUND, k3("CS26"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-with-refund-result-unknown (A009)", C_REFUND, k3("CS18"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-with-payment-result-unknown (A009)", C_ORDER, k1("CS08"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-with-charge-unpaid", C_FAIL, ck(C_FAIL, "CS29"), {"params": {"outcome": "RESOLVED", "reason": "NONE"}}, "GUARD")
cneg("N-CS-CS29-resolved-with-referral-open (A009)", C_REFER, k6("CS23"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-with-account-change-unchecked", C_AGENT, ka("CS25"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-resolved-for-unverified-caller", C_UNVER, ku("CS28"), {"event": CCLOSE()}, "GUARD")
cneg("N-CS-CS29-refused-without-notice", C_UNVER, ku("CS26"), {"event": CCLOSE("REFUSED")}, "GUARD")
cneg("N-CS-CS29-held-without-exception", C_FAIL, ck(C_FAIL, "CS29"), {"params": {"reason": "NONE"}}, "GUARD")
cneg("N-CS-CS29-resolved-with-exception-reason", C_INFO, ck(C_INFO, "CS29"), {"params": {"reason": "OTHER"}}, "GUARD")
cneg("N-CS-CS29-resolved-during-emergency", C_INFO, ck(C_INFO, "CS29"), {"insert": CCALL("r3")}, "GUARD")
cneg("N-CS-CS29-closed-by-unassigned-colleague", C_INFO, ck(C_INFO, "CS29"), {"by": "r2"}, "GUARD")
cneg("N-CS-CS29-close-twice", C_INFO, len(scen(CSX, C_INFO)[4]), {"event": CCLOSE()}, "REPEAT")
# core
ke = lambda op, n=0: ck(C_EMERG, op, n)
cneg("N-CS-CS30-after-close", C_EMERG, len(scen(CSX, C_EMERG)[4]), {"event": CCALL()}, "PRE")
cneg("N-CS-CS30-silent-call", C_EMERG, 0, {"event": E("CS30", None, None, None, "r2", 0)}, "COMM")
cneg("N-CS-CS30-call-to-another-recipient", C_EMERG, 0, {"event": E("CS30", None, None, (SUPV, "help"), "r2", 0)}, "COMM")
cneg("N-CS-CS31-all-clear-by-rep", C_EMERG, ke("CS31"), {"by": "r1", "att": {"all_clear": {"by": "r1"}}}, "ACTOR")
cneg("N-CS-CS31-all-clear-unsigned", C_EMERG, ke("CS31"), {"att": {"all_clear": None}}, "ATTEST")
cneg("N-CS-CS31-all-clear-bound-to-earlier-call", C_EMERG, ke("CS31"), {"att": {"all_clear": {"bind": {"case.id": "cs-4101", "emergency.calls": 1}}}}, "ATTEST")
cneg("N-CS-CS31-all-clear-without-emergency", C_INFO, 1, {"event": CCLR()}, "GUARD")
cneg("N-CS-CS31-all-clear-by-absent-supervisor", C_EMERG, ke("CS31"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
kb = lambda op, n=0: ck(C_ABS, op, n)
cneg("N-CS-CS32-owner-reports-self-absent", C_ABS, kb("CS32"), {"by": "r1"}, "GUARD")
cneg("N-CS-CS32-reported-by-unrostered-person", C_ABS, kb("CS32"), {"by": "r9"}, "GUARD")
cneg("N-CS-CS32-absence-to-another-recipient", C_ABS, kb("CS32"), {"event": E("CS32", None, None, ("cu-1", "case owner absent"), "r2")}, "COMM")
cneg("N-CS-CS32-reported-twice", C_ABS, kb("CS33"), {"event": CABS("r3")}, "GUARD")
cneg("N-CS-CS12-absent-owner-acts", C_ABS, kb("CS33"), {"event": CCOMP("BILLING", by="r1")}, "GUARD")
cneg("N-CS-CS33-handover-to-absent-person", C_ABS, kb("CS33"), {"params": {"to": "r1"}}, "GUARD")
cneg("N-CS-CS33-handover-to-non-rep", C_ABS, kb("CS33"), {"params": {"to": "s2"}}, "GUARD")
cneg("N-CS-CS33-handover-by-rep", C_ABS, kb("CS33"), {"by": "r2"}, "ACTOR")
cneg("N-CS-CS33-handover-by-absent-supervisor", C_ABS, kb("CS33"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
cneg("N-CS-CS12-old-colleague-after-handover", C_ABS, kb("CS12"), {"by": "r2"}, "GUARD")

CSX["knownLimitations"] = [
 {"id": "KL-CS-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-4051.00 is covered; one account, one priced service and one complaint per contact case; r5: a RESOLVED close needs something recorded (information given, an order, an account change, a coverage review told to the customer, a complaint or an offer), with one remedy proposal and, only after a department upheld a referral, one more; a second complaint or order is a new case. r2: an exchange is like for like (the returned model); a different model is an order. r3: when the returned model is no longer on the catalogue, an approved exchange (never handed out) is replaced by a refund or adjustment proposal that a supervisor decides again; a supervisor-approved substitute model is not modelled. The customer notice records the outcome revision it told; a RESOLVED or REFUSED close needs the latest notice to match the latest outcome. Multi-line orders, payment plans, chargebacks, loyalty credits and multi-currency conversion are not modelled."},
 {"id": "KL-CS-SEEDED-STATE", "severity": "minor", "description": "The account record (holder, registered agents, account reference, holder's date of birth, purchased items, refundable amount, balance, currency), the price list entry, the coverage record, the catalogue, the offer opt-in list, the designated department leads, the limits (supervisor remedy limit, referral acceptance window), the rosters and the attendance feed (staff.absent) are trusted set-up inputs from the systems that keep them; CS01 type-checks and bounds them (first id canonical) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-CS-IDENTITY", "severity": "minor", "description": "Verification (CS02) compares two identifiers (account reference and the holder's date of birth) and the caller's id against the holder and the agent list; KEY cannot see whether the caller really is that person beyond those facts. Once verified, the caller stays verified for the case; NOT_VERIFIED is final for the case (the caller may open a new contact). A registered agent may do everything a holder may except discontinue the service and receive sales offers."},
 {"id": "KL-CS-MONEY", "severity": "minor", "description": "Charges come from one price-list entry; payments and refunds are split in parts with unique keys, each bounded by what is left and each needing the provider's result before the next; SETTLED/DONE adds exactly the attempt's amount. Remedies above the supervisor remedy limit cannot be approved here: the supervisor declines it (the customer is told) or the case closes HELD (OVER_LIMIT) for the finance owner outside this model. The model does not see card data or bank details. r2: the provider's result of the latest payment or refund (CS08, CS18) is still recorded after a HELD close, so a late result is never lost; the case is not reopened by it (a follow-up is a new case)."},
 {"id": "KL-CS-EMERGENCY", "severity": "minor", "description": "CS30 (call emergency services) is open to any customer service representative, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops the over-the-counter exchange (CS20) and a RESOLVED close (r5: CS30's guard note now names exactly these) until a rostered supervisor gives a signed all-clear bound to the call count (CS31)."},
 {"id": "KL-CS-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from CS32 (a present colleague reports the owner absent to the supervisor); an absent person cannot act. When the owner is absent any rostered present colleague may act and a supervisor hands the case over (CS33). Closing needs no supervisor and always has a HELD outcome with a stated exception. r4: the absence report (CS32) is never made by the member of staff a complaint names, the account holder or a registered agent; an absence is not lifted within the case."},
 {"id": "KL-CS-CONSENT", "severity": "minor", "description": "Withdrawal of consent to sales offers (CS11) is taken by phone and recorded by any present representative for the customer id given, also before a case opens; the model trusts that the person asking is the customer (a withdrawal only stops offers, so a false one does no harm)."},
 {"id": "KL-CS-REFERRAL", "severity": "minor", "description": "A referral is tracked until the department lead it was sent to accepts it and records a signed finding; when that lead does not accept within the set-up acceptance window (limits.referralAckMinutes, stamped at sending) or is recorded absent, the representative re-sends it to another designated lead never tried before (CS21, history kept), and only the latest lead may accept or decide. Until a lead decides, the case closes only HELD (REFERRAL_PENDING). The representative who executes a refund or credit note may also check its effect (CS24); the check reads the provider and account records, not the representative's word."},
 {"id": "KL-CS-LAW", "severity": "minor", "boundary": "LAW", "description": "Consumer protection, refund, billing dispute and data protection rules (Trinidad and Tobago: Consumer Protection and Safety Act, Data Protection Act 2011, not verified here) are rules of law; KEY checks the recorded facts against the set-up values and does not judge legal sufficiency."},
]
CSX["lintWaivers"] = []
CSX["corpusWaivers"] = []


# ===================================================================== r2: AUDIT-A1-D301-r1 (CS)
_cb = [COPEN(), CVER(), CCOMP("BILLING"), CEXAM("VALID", "BILLING_ERROR")]
R2_C = {
 "R2-CS-AC06-late-refund-result-after-held-close": (["0:verified", "2:valid", "3:refund", "5:held"],
     _cb + [CREM("REFUND", 120), CDEC(), CREF(120), CCLOSE("HELD", "PROVIDER_RESULT_UNKNOWN"), CRRES()],
     {"case.status": "CLOSED", "case.outcome": "HELD", "refund.done": 120}),
 "R2-CS-AC06-second-notice-after-remedy": (["0:verified", "2:valid", "3:refund", "5:resolved"],
     _cb + [CNOTE(), CREM("REFUND", 120), CDEC(), CREF(120), CRRES(), CEFF(), CNOTE(), CCLOSE()],
     {"case.status": "CLOSED", "case.outcome": "RESOLVED", "notice.no": 2}),
 "R2-SWEEP-early-notice-decline-told-again": (["0:verified", "2:valid", "3:refund", "5:resolved"],
     _cb + [CNOTE(), CREM("REFUND", 120), CDEC("DECLINED"), CNOTE(), CCLOSE()],
     {"case.status": "CLOSED", "case.outcome": "RESOLVED", "notice.log": ["OUTCOME", "OUTCOME"]}),
 "R2-SWEEP-early-notice-discontinue-told-again": (["0:verified", "5:resolved"],
     [COPEN(), CVER(), CNOTE(), CCHG("DISCONTINUE"), CACHK(), CNOTE(), CCLOSE()],
     {"case.status": "CLOSED", "case.outcome": "RESOLVED", "notice.rev": 2}),
}
for sid, (br, evs, fin) in R2_C.items():
    CSX["scenarios"].append((sid, br, None, CI, evs, [(len(evs) - 1, {"case.status": "CLOSED"})], fin, None))
kn = lambda sid, op, n=0: ck(sid, op, n)
_n2 = "R2-CS-AC06-second-notice-after-remedy"
cneg("N-R2-CS-AC02-named-cover-refers-own-complaint", C_REFER, k6("CS21"), {"insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-R2-CS-AC04-exchange-unapproved-item", C_EXCH, k5("CS20"), {"params": {"newItemId": "ha-y1"}}, "GUARD")
cneg("N-R2-CS-AC06-notice-before-remedy-then-resolved", _n2, kn(_n2, "CS26", 1), {"event": CCLOSE()}, "GUARD")
cneg("N-R2-CS-AC06-stale-notice-then-decline", "R2-SWEEP-early-notice-decline-told-again",
     kn("R2-SWEEP-early-notice-decline-told-again", "CS26", 1), {"event": CCLOSE()}, "GUARD")
cneg("N-R2-CS-AC06-notice-before-account-change", "R2-SWEEP-early-notice-discontinue-told-again",
     kn("R2-SWEEP-early-notice-discontinue-told-again", "CS26", 1), {"event": CCLOSE()}, "GUARD")
# sweeps: named staff on every representative op; notice current for REFUSED; no second notice without a change
cneg("N-R2-SWEEP-CS15-named-cover-proposes-remedy", C_REFER, k6("CS15"), {"insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-R2-SWEEP-CS26-named-cover-tells-outcome", C_REFER, k6("CS26"), {"insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-R2-SWEEP-CS29-named-cover-closes", C_REFER, k6("CS29"), {"insert": CABS("r3"), "by": "r2"}, "GUARD")
cneg("N-R2-SWEEP-CS26-second-notice-without-change", C_REFUND, len(_c3) - 1, {"event": CNOTE()}, "GUARD")
cneg("N-R2-SWEEP-CS20-exchange-twice", C_EXCH, k5("CS24"), {"event": CEXCH()}, "REPEAT")

# ===================================================================== r3: AUDIT-A2-D301-r2 (CS)
_cx = [COPEN(), CVER(), CCOMP("PRODUCT"), CEXAM("VALID", "PRODUCT_DEFECT"), CCMP(), CREM("EXCHANGE", 0), CDEC()]
R3_C = {
 "R3-CS-AC06-outcome-notice-burns-refusal-notice": (["0:verified", "5:refused"], CI,
     [COPEN(), CVER(), CRFS("NOT_OFFERED"), CNOTE("OUTCOME"), CNOTE("REFUSAL"), CCLOSE("REFUSED")],
     {"case.status": "CLOSED", "case.outcome": "REFUSED", "notice.log": ["OUTCOME", "REFUSAL"]}),
 "R3-CS-AC06-exchange-of-discontinued-model": (["0:verified", "2:valid", "3:exchange", "3:refund", "5:resolved"],
     init_of(CI, catalogue__items=["ha-y1"]),
     _cx + [CREM("REFUND", 100), CDEC("APPROVED", "s2"), CREF(100), CRRES(done=100), CEFF(), CNOTE(), CCLOSE()],
     {"case.status": "CLOSED", "case.outcome": "RESOLVED", "remedy.log": ["EXCHANGE", "REFUND"], "refund.done": 100}),
}
for sid, (br, ini, evs, fin) in R3_C.items():
    CSX["scenarios"].append((sid, br, None, ini, evs, [(len(evs) - 1, {"case.status": "CLOSED"})], fin, None))
_dx = "R3-CS-AC06-exchange-of-discontinued-model"
cneg("N-R3-CS-AC02-named-supervisor-hands-over", C_REFUND, k3("CS13"),
     {"before": {k3("CS12"): {"params": {"aboutStaffId": "s1"}}}, "event": CHAND("r3", "s1")}, "GUARD")
cneg("N-R3-SWEEP-CS16-named-supervisor-decides", C_REFUND, k3("CS16"), {"before": {k3("CS12"): {"params": {"aboutStaffId": "s1"}}}}, "GUARD")
cneg("N-R3-SWEEP-CS15-second-exchange-of-discontinued-model", _dx, ck(_dx, "CS15", 1), {"params": {"remedy": "EXCHANGE", "amount": 0}}, "GUARD")
cneg("N-R3-SWEEP-CS15-re-proposal-while-exchange-model-available", C_EXCH, k5("CS20"), {"event": CREM("REFUND", 100)}, "GUARD")
cneg("N-R3-SWEEP-CS20-discontinued-model-handed-out", _dx, ck(_dx, "CS15", 1), {"event": CEXCH()}, "GUARD")
cneg("N-R3-SWEEP-CS26-same-notice-twice-at-same-revision", "R3-CS-AC06-outcome-notice-burns-refusal-notice", 4,
     {"event": CNOTE("OUTCOME")}, "GUARD")


# ===================================================================== r4: AUDIT-A3-D301-r3 (CS)
_ob = "R3-CS-AC06-outcome-notice-burns-refusal-notice"
CSX["scenarios"].append(("R4-CS-AC02-named-staff-complaint-owner-examines", ["0:verified", "2:valid", "3:bill adjustment", "5:resolved"], None, CI,
                         [COPEN(), CVER(), CCOMP("SERVICE", "r2"), CABS("r3"), CHAND("r3"), CEXAM("VALID", "SERVICE_FAULT", "r3"),
                          CREM("ADJUST", 80, "r3"), CDEC("DECLINED"), CNOTE(by="r3"), CCLOSE(by="r3")],
                         [(3, {"staff.absent": ["r1"]})], dict(CLOSEDC, **{"case.outcome": "RESOLVED", "case.owner": "r3"}), None))
cneg("N-R4-CS-AC02-named-reports-owner-absent", C_REFER, k6("CS13"), {"event": CABS("r2")}, "GUARD")
cneg("N-R4-CS-AC06-notice-alternate-kinds", _ob, 5, {"event": CNOTE("OUTCOME")}, "GUARD")
cneg("N-R4-SWEEP-CS32-account-agent-reports-owner-absent", C_REFUND, k3("CS13"), {"init": {"account.agents": ["ag-5", "r2"]}, "event": CABS("r2")}, "GUARD")
cneg("N-R4-SWEEP-CS26-third-notice-same-kind-as-first", _ob, 5, {"event": CNOTE("REFUSAL")}, "GUARD")


# ===================================================================== r5: review round 1 HOLD sweeps (CS)
cneg("N-R5-SWEEP-CS29-resolved-coverage-result-untold", C_ORDER, k1("CS26"), {"event": CCLOSE()}, "GUARD")
cneg("N-R5-SWEEP-CS29-resolved-verified-nothing-recorded", C_BILL, ck(C_BILL, "CS04"), {"event": CCLOSE()}, "GUARD")

# ===================================================================== r6: known limitations rewritten as whole sentences (delta review, sonnet 4)
def kl_set(spec, kid, text):
    for k in spec["knownLimitations"]:
        if k["id"] == kid:
            k["description"] = text
            return
    raise KeyError(kid)


kl_set(CSX, "KL-CS-CORE", (
    "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-4051.00 is covered. A contact case holds one "
    "account, one priced service and one complaint; a second complaint or order is a new case. A complaint gets one remedy "
    "proposal, and one more only after a department upheld a referral or after an approved exchange of a model no longer on the "
    "catalogue (then a refund or adjustment, decided again by a supervisor). An exchange is like for like (the returned model); a "
    "different model is an order, and a supervisor-approved substitute model is not modelled. A RESOLVED close needs something "
    "recorded: information given, an order, an account change, a coverage review told to the customer, a complaint or an offer. "
    "The customer notice records the outcome revision it told, at most one OUTCOME and one REFUSAL notice per revision, and a "
    "RESOLVED or REFUSED close needs the latest notice to match the latest outcome. Multi-line orders, payment plans, chargebacks, "
    "loyalty credits and multi-currency conversion are not modelled."))
kl_set(CSX, "KL-CS-MONEY", (
    "Charges come from one price-list entry. Payments and refunds are split in parts with unique keys, each bounded by what is "
    "left and each needing the provider's result before the next; SETTLED or DONE adds exactly the attempt's amount. Remedies "
    "above the supervisor remedy limit cannot be approved here: the supervisor declines them (the customer is told) or the case "
    "closes HELD (OVER_LIMIT) for the finance owner outside this model. The provider's result of the latest payment or refund "
    "(CS08, CS18) is still recorded after a HELD close, so a late result is never lost; it does not reopen the case (a follow-up "
    "is a new case). The model does not see card data or bank details."))
kl_set(CSX, "KL-CS-EMERGENCY", (
    "CS30 (call emergency services) is open to any customer service representative, assigned or not, rostered or not, present or "
    "not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; it is repeatable and "
    "every caller and time is logged. It opens an active emergency that stops the over-the-counter exchange (CS20) and a RESOLVED "
    "close until a rostered supervisor gives a signed all-clear bound to the call count (CS31). CS30's guard note names exactly "
    "these steps."))
kl_set(CSX, "KL-CS-STAFFING", (
    "Absence comes from the attendance feed (staff.absent) and from CS32, in which a present colleague reports the owner absent to "
    "the supervisor; an absent person cannot act, and an absence is not lifted within the case. The absence report is never made "
    "by the member of staff a complaint names, the account holder or a registered agent. When the owner is absent any rostered "
    "present colleague may act and a supervisor hands the case over (CS33). Closing needs no supervisor and always has a HELD "
    "outcome with a stated exception."))

# ===================================================================== 43-5032.00 Dispatchers, Except Police, Fire, and Ambulance
DSP, DSUP, TECH = "dispatcher", "dispatch supervisor", "field technician"
KEYCAD = "KEY (traffic and computer-aided dispatch feed)"
dp = Core(DSP, DSUP, "staff.dispatchers", "staff.supervisors", {}, {"emergency": ["2725"], "absence": ["2731"]},
          {"emergency": "DP22", "allclear": "DP23", "absence": "DP24", "handover": "DP25"}, extra_early=("DP19", "DP20", "DP21"),
          hazards="a crew member injured on site or on the road, a gas or refrigerant leak, a road accident involving a crew, a "
                  "customer collapsing during a home visit")
NOT_CANCELLED = "cancel.requested!"
dp.stops = ("dispatch (DP06), read-back and moving (DP07), reassignment (DP12), vehicle swap (DP26), supplies issue (DP17) and a "
            "COMPLETED close (the job sheet of work already done, DP14, is not stopped)")
NO_REFUSAL = "refusal.standing! OR refusal.standing=false"
ADVISED = "hazard.no=0 OR hazard.advisedNo=@hazard.no AND sched.crewId in @hazard.advisedFor"  # r2: per crew, not per number
ADVISED_ME = "hazard.no=0 OR hazard.advisedNo=@hazard.no AND $actor in @hazard.advisedFor"
NOT_REFUSER = "refusal.by! OR $actor nin @refusal.by"
LATE = ("$late=false AND wo.priority=ROUTINE OR $late=false AND $now<=@wo.at+@setup.urgentMinutes"
        " OR $late=true AND wo.priority=URGENT AND $now>@wo.at+@setup.urgentMinutes")

DPX = {"code": "43-5032.00",
 "pilotRoles": ["HVAC-R02 service dispatch of maintenance, repair and installation crews (HVAC pilot)",
                "MD-R03 dispatch of home visits by field staff (Med Domain pilot)"],
 "purpose": "Run one work order from the customer's request to its close: prepare the work order and decide its priority, "
            "determine the crew, vehicle and materials it needs, prepare the run schedule with a crew that is on shift, "
            "qualified and has not refused, order supplies and issue them against a signed slip, dispatch by radio or phone in "
            "time, relay messages within the territory, advise crews of traffic and hazards before they move, monitor location "
            "and utilization, restore service after a disruption by reassigning or arranging a supervisor-approved repair, record "
            "the work done, charges, expenses and parts, keep the customer told, and close; an emergency call, a crew's refusal "
            "of an unsafe assignment and the customer's cancellation are open at all times.",
 "actors": ["Dispatcher (work order owner and colleagues on the roster)", "Dispatch supervisor", "Field technician (crew lead)",
            "Customer", "KEY (traffic and computer-aided dispatch feed)", "Approved repair vendor and supplier", "Emergency services"],
 "groups": [("G01", "Work orders and run schedules", ["2728", "2732", "2727", "2726"]),
            ("G02", "Dispatch and field communication", ["2723", "2725", "2733", "2729", "2730"]),
            ("G03", "Restoration, supplies and records", ["2724", "2735", "2731"])],
 "journey": [("Service request received and the work order prepared", "priority?", ["routine", "urgent"]),
             "Crew, vehicle and materials determined; run schedule prepared; supplies ordered and issued",
             ("Crew dispatched by radio; hazards advised; location and utilization monitored", "on track?", ["on track", "disrupted"]),
             ("Service restored after a disruption", "how?", ["reassigned", "repair arranged"]),
             "Work done reported; charges, expenses and parts recorded; customer told",
             ("Close the work order", "how does it end?", ["completed", "cancelled", "held"])],
 "ops": [
  ("DP01", ["2728", "2731"], DSP, "initiate", "work order case opened for one customer request; rosters, crews, fleet, territory, vendors, tariff and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "monitor.unavailMarker:=CREW_UNAVAILABLE", "hazard.no:=0", "dispatch.no:=0", "issue.total:=0",
                         "repair.spent:=0", "supplies.spent:=0", "emergency.calls+=0",
                         "issue.current:=0", "issue.carried:=0"],
   "a rostered, present dispatcher, who becomes the owner; every set-up value typed and bounded; workflow state carried in is "
   "refused", "work order log", "SSMM", None),
  ("DP02", ["2728", "2726"], DSP, "capture", "customer's service request received and the work order prepared with its job type and priority",
   [dp.OPEN], ["wo.state:=RECEIVED", "wo.customerId:=$customerId", "wo.jobType:=$jobType", "wo.priority:=$priority", "wo.at:=$now",
               "wo.by:=$actor"],
   "owner or cover, present; the customer is the case's own customer and an account of record; not after a cancellation; stamped "
   "with the receipt time; once", "work order", "SSMM", None),
  ("DP03", ["2726"], DSP, "notify", "customer told: request confirmed, arrival time, delay or completion",
   [dp.OPEN], ["cust.count+=1", "cust.last:=$about", "cust.log<<$about"],
   "a rostered, present dispatcher; message only to the work order's customer, who is the case's customer; COMPLETION only once "
   "the work is reported done; repeatable", "customer contact log", "SSMM", None),
  ("DP04", ["2732"], DSP, "plan", "crew size, certification, vehicle class and materials determined from the work order",
   [dp.OPEN], ["plan.crewSize:=$crewSize", "plan.certNeeded:=$certNeeded", "plan.vehicleClass:=$vehicleClass",
               "plan.materials:=$materials", "wo.state:=PLANNED", "plan.by:=$actor"],
   "owner or cover, present; only a received work order; repair and installation work always needs a certified crew; materials "
   "within the per-order maximum; once", "resource plan", "SSMM", None),
  ("DP05", ["2727"], DSP, "schedule", "work order placed on the daily run schedule with a crew, a vehicle and a time slot",
   [dp.OPEN], ["sched.crewId:=$crewId", "sched.vehicleId:=$vehicleId", "sched.slot:=$slot", "wo.state:=SCHEDULED",
               "sched.log<<$crewId", "sched.by:=$actor", "issue.current:=0", "issue.carried+=@issue.current"],
   "owner or cover, present; not after a cancellation; the crew is on shift, present, certified when needed and has not refused "
   "this work order; the vehicle is in the ready fleet and not down; again only when the scheduled crew refused or is absent before dispatch",
   "run schedule", "SSMM", None),
  ("DP06", ["2723"], DSP, "request", "crew and vehicle dispatched to the customer's location by radio or telephone (dispatch call to the crew lead)",
   [dp.OPEN], ["wo.state:=DISPATCHED", "dispatch.no+=1", "dispatch.at:=$now", "dispatch.crews<<@sched.crewId", "dispatch.lateLog<<$late",
               "dispatch.callsAt:=@emergency.calls"],
   "owner or cover, present; only a scheduled work order, not cancelled; no active emergency; no refusal standing and the crew "
   "never one who refused; r2: the scheduled crew lead advised of the latest hazard; vehicle not down; crew present; an urgent dispatch after the urgent window "
   "declares itself late; message only to the scheduled crew lead; once", "dispatch log", "SSMM", None),
  ("DP07", ["2725"], TECH, "acknowledge", "crew lead reads back the dispatch over the radio and is en route",
   [dp.OPEN], ["dispatch.ackNo:=@dispatch.no", "wo.state:=EN_ROUTE", "dispatch.ackLog<<$actor"],
   "only the dispatched crew lead, present; once per dispatch; r2: never after the customer cancelled, never by a lead who refused "
   "or while a refusal stands, r5: never during an active emergency, and only once that lead was advised of the latest hazard (so a reassigned crew is advised before it "
   "moves); message to the work order owner", "radio read-back", "SSMM", None),
  ("DP08", ["2725", "2729"], DSP, "notify", "message or work order change relayed to a crew, supervisor or field inspector in the territory",
   [dp.OPEN], ["relay.count+=1", "relay.lastAbout:=$about", "relay.lastTo:=$toId", "relay.log<<$toId", "relay.since<<$toId",
               "relay.afterCancel<<$toId"],
   "a rostered, present dispatcher; recipient on the territory's channel list and is the message's addressee; a stand-down to "
   "the lead on the work only after the customer cancelled; r5/r6: a stand-down with no cancellation only to the lead a "
   "reassignment replaced (never the lead on the work), and any message to that lead is a stand-down; r6: after a cancellation "
   "every relay is a stand-down and the leads stood down since the cancellation are kept per lead (relay.afterCancel); "
   "repeatable", "radio and message log", "SSMM", None),
  ("DP09", ["2733"], KEYCAD, "capture", "traffic problem or hazard in the territory received from the traffic and dispatch feed",
   [dp.OPEN], ["hazard.no+=1", "hazard.kind:=$kind", "hazard.log<<$kind", "hazard.advisedFor:=[]"],
   "an area of this territory; every report numbered; r2: a new number clears the advised-crews list (each crew is advised of "
   "the latest); repeatable", "hazard feed entry", "XXXX", None),
  ("DP10", ["2733"], DSP, "notify", "the scheduled crew lead advised of the latest traffic problem or hazard",
   [dp.OPEN], ["hazard.advisedNo:=@hazard.no", "hazard.advisedFor<<$toId", "hazard.advisedLog<<$toId"],
   "a rostered, present dispatcher; per crew lead, not per number; r3: any present crew lead on shift, so a lead about to be "
   "dispatched, rescheduled or reassigned is advised BEFORE its dispatch call; once per lead and hazard number; message only to "
   "that lead", "advisory log", "SSMM", None),
  ("DP11", ["2730", "2729"], DSP, "monitor", "crew location and utilization checked on the map: on track or disrupted, with the cause",
   [dp.OPEN], ["monitor.lastDispatch:=@dispatch.no", "wo.track:=$onTrack", "wo.cause:=$cause", "monitor.log<<$onTrack", "monitor.causes<<$cause",
               "monitor.utilization:=$utilizationPct", "fleet.down<<$downVehicleId"],
   "a rostered, present dispatcher; only a dispatch in progress (acknowledged or not, so a crew that never answers can be "
   "reported unavailable); r3: as often as the situation changes, any kind after any kind (a breakdown after a site-access "
   "disruption; back ON_TRACK once a disruption clears, never while the scheduled vehicle is down; r4: a crew reported "
   "unavailable on this dispatch returns ON_TRACK only by an explicit CREW_AVAILABLE entry, and later entries never clear it); ON_TRACK only with no cause, DISRUPTED only with one; a breakdown names the "
   "scheduled vehicle, which is taken out of service (fleet.down), any other report names no vehicle ('none')", "monitoring log",
   "SSMM", None),
  ("DP12", ["2723", "2724"], DSP, "request", "service restored by reassigning the work order to another crew lead (dispatch call to the new crew lead)",
   [dp.OPEN], ["sched.crewId:=$crewId", "sched.vehicleId:=$vehicleId", "wo.state:=DISPATCHED", "wo.track:=~", "dispatch.no+=1",
               "dispatch.crews<<$crewId", "reassign.log<<$crewId", "reassign.from<<@sched.crewId", "dispatch.callsAt:=@emergency.calls",
               "issue.current:=0", "issue.carried+=@issue.current", "reassign.toTell:=@sched.crewId", "relay.since:=[]",
               "monitor.causes:=[]"],
   "owner or cover, present; only a dispatch in progress that was reported disrupted or had an emergency call (now all-clear) "
   "since it went out; not cancelled, no active emergency, no refusal standing; the crew is on shift, present, certified when "
   "needed, never one who refused and never one moved off this work order before; r6: always a lead other than the scheduled one "
   "(a vehicle swap for the same lead is DP26), so the parts count moves to the replaced lead and the replaced lead is to be "
   "stood down only here; only once the lead replaced by the previous reassignment was stood down; never a vehicle reported "
   "down; the new crew lead advised of the latest hazard before this call; message only to the new crew lead; repeatable",
   "reassignment log",
   "SSMM", None),
  ("DP13", ["2724"], DSP, "request", "repair of a broken-down vehicle arranged with an approved vendor, approved by a dispatch supervisor",
   [dp.OPEN], ["repair.vehicles<<$vehicleId", "repair.spent+=$cost", "repair.keys<<$key", "repair.no+=1", "repair.decider:=$approver"],
   "owner or cover, present; only a vehicle reported broken down in this work order (fleet.down) and not already sent for repair; "
   "the vendor approved; the cost within the per-order repair limit less what was spent; repair key never used before; a present, "
   "rostered supervisor approves; message only to that vendor; repeatable (the crew is reassigned to another vehicle with or "
   "without the repair)", "repair order", "SSAA", None),
  ("DP14", ["2731", "2725"], TECH, "complete", "crew lead reports the work done with the job sheet (hours and parts used)",
   [dp.OPEN], ["wo.state:=WORK_DONE", "work.hours:=$hours", "work.parts:=$partsUsed", "work.by:=$actor"],
   "only the dispatched crew lead, present; only en route and not disrupted; r3: work physically done before a late cancellation "
   "is still reported until THIS lead was stood down (r6: per lead, relay.afterCancel); never by a lead who refused; r5: parts used no more than were issued to this lead (issue.current, reset when the lead "
   "changes); signed and bound to "
   "the work order and the dispatch number; once", "job sheet", "SSMM", ["job_sheet"]),
  ("DP15", ["2731"], DSP, "capture", "charges, expenses and parts used recorded for the work order",
   [dp.OPEN], ["records.charge:=$charge", "records.expense:=$expense", "records.expenseRef:=$expenseRef", "records.parts:=@work.parts",
               "records.issued:=@issue.total", "records.withReplacedLeads:=@issue.carried", "records.by:=$actor"],
   "owner or cover, present; only once the work is done; charge from the tariff; expense within the per-order limit; once",
   "work order record", "SSMM", None),
  ("DP16", ["2735"], DSP, "request", "supplies or equipment ordered from an approved supplier into stock",
   [dp.OPEN], ["supplies.spent+=$amount", "supplies.keys<<$key", "stock.onHand+=$qty", "supplies.log<<$key"],
   "a rostered, present dispatcher; approved supplier; quantity within the maximum; amount within the supplies limit less what "
   "was spent; order key never used before; message only to that supplier; repeatable", "purchase order", "SSMM", None),
  ("DP17", ["2735"], DSP, "transfer", "supplies issued to the scheduled crew lead, who signs the issue slip",
   [dp.OPEN], ["issue.total+=$qty", "issue.log<<$toId", "issue.current+=$qty"],
   "owner or cover, present; only to the scheduled crew lead of a scheduled or dispatched work order; quantity within the stock on "
   "hand less what was issued; r5: never during an active emergency; r2: never after the customer cancelled, never to a lead who refused; the crew lead signs, bound to "
   "the work order; repeatable", "issue slip", "SSMM", ["issue_slip"]),
  ("DP18", ["2731"], DSP, "complete", "work order closed with its outcome and, when held, the recorded reason",
   [dp.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "owner or cover, present; COMPLETED only with the work done, records kept, the customer told of completion, every hazard "
   "advised, no emergency and no refusal standing; CANCELLED only on the customer's cancellation, before dispatch or with the crew "
   "stood down, never after the work was done; HELD with a stated reason; needs no supervisor", "close record", "SSMM", None),
  ("DP19", ["2726"], DSP, "revoke", "customer's cancellation of the service request recorded",
   [dp.LIVE], ["cancel.requested:=true", "cancel.by:=$actor", "relay.afterCancel:=[]"],
   "any present dispatcher; every status but CLOSED, also before the case opens; only for the case's own customer; stops "
   "scheduling, dispatch and reassignment; once", "cancellation record", "SSMM", None),
  ("DP20", ["2723"], TECH, "reject", "field technician's refusal of an unsafe assignment recorded (right to refuse unsafe work)",
   [dp.LIVE], ["refusal.standing:=true", "refusal.no+=1", "refusal.by<<$actor"],
   "any field technician; every status but CLOSED; dispatch and reassignment stop for everyone until a supervisor reviews it, and "
   "the refusing technician is never dispatched on this work order; each technician refuses once", "refusal record", "SSMM", None),
  ("DP21", ["2723"], DSUP, "resume", "refusal reviewed by a dispatch supervisor and the hazard behind it resolved: dispatch may resume for others",
   [dp.LIVE], ["refusal.standing:=false", "refusal.reviewNo:=@refusal.no"],
   "a rostered, present supervisor; only while a refusal stands; signed and bound to the case and the refusal number; the refusing "
   "technician stays excluded", "refusal review", "SSMM", ["refusal_review"]),
  ("DP26", ["2723", "2724"], DSP, "request",
   "service restored by sending the same crew lead on with another vehicle (r6: vehicle swap, dispatch call to the same lead)",
   [dp.OPEN], ["sched.vehicleId:=$vehicleId", "wo.state:=DISPATCHED", "wo.track:=~", "dispatch.no+=1", "dispatch.callsAt:=@emergency.calls",
               "swap.log<<$vehicleId", "monitor.causes:=[]"],
   "owner or cover, present; only a dispatch in progress that was reported disrupted or had an emergency call (now all-clear) "
   "since it went out; not cancelled, no active emergency, no refusal standing, the lead never one who refused and present; "
   "never when the lead was reported unavailable on this dispatch (monitor.causes); a ready vehicle that is not down and differs "
   "from the current one; the lead advised of the latest hazard; the parts issued to the lead stay with the lead (no replaced "
   "lead, nothing to stand down); message only to the scheduled crew lead; repeatable", "vehicle swap log", "SSMM", None)],
 "guards": {
  "DP02": [dp.ASSIGNED, dp.PRESENT, NOT_CANCELLED, "$customerId=@case.customerId", "$customerId in @customers.accounts"],
  "DP03": dp.MAIN + ["wo.customerId=@case.customerId", "cust.count! OR cust.count>=0", "$about!=COMPLETION OR wo.state=WORK_DONE"],
  "DP04": [dp.ASSIGNED, dp.PRESENT, "wo.state=RECEIVED", "$certNeeded=true OR wo.jobType in MAINTENANCE|HOME_VISIT",
           "$materials<=@limits.maxQty"],
  "DP05": [dp.ASSIGNED, dp.PRESENT, NOT_CANCELLED, "wo.customerId=@case.customerId", "wo.state=PLANNED OR wo.state=SCHEDULED AND sched.crewId in @refusal.by OR wo.state=SCHEDULED AND sched.crewId in @staff.absent",
           "$crewId in @crews.onShift", "$crewId nin @staff.absent", "plan.certNeeded=false OR $crewId in @crews.certified",
           "refusal.by! OR $crewId nin @refusal.by", "$vehicleId in @fleet.ready", "fleet.down! OR $vehicleId nin @fleet.down"],
  "DP06": [dp.ASSIGNED, dp.PRESENT, "wo.state=SCHEDULED", NOT_CANCELLED, dp.NO_EMERG, NO_REFUSAL,
           "refusal.by! OR sched.crewId nin @refusal.by", ADVISED, "fleet.down! OR sched.vehicleId nin @fleet.down",
           "sched.crewId nin @staff.absent", LATE],
  "DP07": ["$actor=@sched.crewId", dp.PRESENT, "wo.state=DISPATCHED", "dispatch.ackNo! OR dispatch.ackNo!=@dispatch.no", dp.NO_EMERG,
           NOT_CANCELLED, NOT_REFUSER, NO_REFUSAL, ADVISED_ME],
  "DP08": dp.MAIN + ["$toId in @territory.members", "relay.count! OR relay.count>=0",
                     "cancel.requested! OR $about=STAND_DOWN",
                     "$about!=STAND_DOWN OR cancel.requested=true AND $toId=@sched.crewId OR $toId=@reassign.toTell AND $toId!=@sched.crewId",
                     "reassign.toTell! OR reassign.toTell=@sched.crewId OR $toId!=@reassign.toTell OR $about=STAND_DOWN"],
  "DP09": ["hazard.no! OR hazard.no>=0", "$areaId in @territory.areas"],
  "DP10": dp.MAIN + ["$toId in @crews.onShift", "$toId nin @staff.absent", "hazard.no>=1",
                     "hazard.advisedNo! OR hazard.advisedNo!=@hazard.no OR $toId nin @hazard.advisedFor"],
  "DP11": dp.MAIN + ["wo.state in DISPATCHED|EN_ROUTE", "wo.track! OR wo.track in ON_TRACK|DISRUPTED", "$onTrack=DISRUPTED OR fleet.down! OR sched.vehicleId nin @fleet.down",
                     "$onTrack=ON_TRACK AND $cause in NONE|CREW_AVAILABLE OR $onTrack=DISRUPTED AND $cause in VEHICLE_BREAKDOWN|CREW_UNAVAILABLE|SITE_ACCESS",
                     "$onTrack=DISRUPTED OR $cause=CREW_AVAILABLE OR monitor.causes! OR monitor.unavailMarker nin @monitor.causes",
                     "$cause=VEHICLE_BREAKDOWN AND $downVehicleId=@sched.vehicleId OR $cause!=VEHICLE_BREAKDOWN AND $downVehicleId=none"],
  "DP12": [dp.ASSIGNED, dp.PRESENT, "wo.state in DISPATCHED|EN_ROUTE",
           "wo.track=DISRUPTED OR emergency.calls>@dispatch.callsAt AND emergency.active=false", NOT_CANCELLED, dp.NO_EMERG, NO_REFUSAL,
           "$crewId!=@sched.crewId", "reassign.from! OR $crewId nin @reassign.from",
           "refusal.by! OR $crewId nin @refusal.by", "$crewId in @crews.onShift", "$crewId nin @staff.absent",
           "plan.certNeeded=false OR $crewId in @crews.certified", "$vehicleId in @fleet.ready", "fleet.down! OR $vehicleId nin @fleet.down",
           "reassign.toTell! OR reassign.toTell=@sched.crewId OR reassign.toTell in @relay.since",
           "hazard.no=0 OR hazard.advisedNo=@hazard.no AND $crewId in @hazard.advisedFor"],
  "DP26": [dp.ASSIGNED, dp.PRESENT, "wo.state in DISPATCHED|EN_ROUTE",
           "wo.track=DISRUPTED OR emergency.calls>@dispatch.callsAt AND emergency.active=false", NOT_CANCELLED, dp.NO_EMERG, NO_REFUSAL,
           "refusal.by! OR sched.crewId nin @refusal.by", "sched.crewId nin @staff.absent",
           "monitor.causes! OR monitor.unavailMarker nin @monitor.causes", "$vehicleId in @fleet.ready",
           "fleet.down! OR $vehicleId nin @fleet.down", "$vehicleId!=@sched.vehicleId", "reassign.toTell! OR reassign.toTell=@sched.crewId OR reassign.toTell in @relay.since", ADVISED],
  "DP13": [dp.ASSIGNED, dp.PRESENT, "$vehicleId in @fleet.ready", "$vehicleId in @fleet.down", "repair.vehicles! OR $vehicleId nin @repair.vehicles",
           "$vendorId in @vendors.approved", "$cost<=@limits.repair-@repair.spent",
           "repair.keys! OR $key nin @repair.keys", "$approver in @staff.supervisors", "$approver nin @staff.absent"],
  "DP14": ["$actor=@sched.crewId", dp.PRESENT, "wo.state=EN_ROUTE", "wo.track! OR wo.track=ON_TRACK", "$partsUsed<=@issue.current",
           "cancel.requested! OR relay.afterCancel! OR $actor nin @relay.afterCancel", NOT_REFUSER],
  "DP15": [dp.ASSIGNED, dp.PRESENT, "wo.state=WORK_DONE", "$charge=@tariff.callOut", "$expense<=@limits.expense"],
  "DP16": dp.MAIN + ["$supplierId in @suppliers.approved", "$qty<=@limits.maxQty", "$amount<=@limits.supplies-@supplies.spent",
                     "supplies.keys! OR $key nin @supplies.keys"],
  "DP17": [dp.ASSIGNED, dp.PRESENT, "wo.customerId=@case.customerId", "wo.state in SCHEDULED|DISPATCHED|EN_ROUTE", "$toId=@sched.crewId", "$qty<=@stock.onHand-@issue.total",
           NOT_CANCELLED, dp.NO_EMERG, "refusal.by! OR $toId nin @refusal.by"],
  "DP18": [dp.ASSIGNED, dp.PRESENT,
           "$outcome=HELD AND $reason!=NONE OR $outcome!=HELD AND $reason=NONE",
           "$outcome!=COMPLETED OR wo.state=WORK_DONE AND records.charge? AND cust.last=COMPLETION",
           "$outcome!=COMPLETED OR emergency.active! OR emergency.active=false",
           "$outcome!=COMPLETED OR " + NO_REFUSAL,
           "$outcome!=COMPLETED OR " + ADVISED,
           "$outcome!=CANCELLED OR cancel.requested=true",
           "$outcome=HELD OR reassign.toTell! OR reassign.toTell=@sched.crewId OR reassign.toTell in @relay.since",
           "$outcome!=CANCELLED OR wo.state! OR wo.state in RECEIVED|PLANNED|SCHEDULED"
           " OR wo.state in DISPATCHED|EN_ROUTE AND sched.crewId in @relay.afterCancel"],
  "DP19": [dp.PRESENT_ANY, "$customerId=@case.customerId"],
  "DP20": ["refusal.by! OR $actor nin @refusal.by"],
  "DP21": dp.SUP + ["refusal.standing=true"]},
 "params": {"DP02": {"customerId": "id", "jobType": "enum MAINTENANCE|REPAIR|INSTALL|HOME_VISIT", "priority": "enum ROUTINE|URGENT"},
            "DP03": {"about": "enum CONFIRMATION|ETA|DELAY|COMPLETION"},
            "DP04": {"crewSize": "int 1..8", "certNeeded": "bool", "vehicleClass": "enum VAN|TRUCK|CAR", "materials": "int 0..10000"},
            "DP05": {"crewId": "id", "vehicleId": "id", "slot": "int 0..1439"}, "DP06": {"late": "bool"},
            "DP08": {"toId": "id", "about": "enum WORK_ORDER_CHANGE|SUPERVISOR_INSTRUCTION|INSPECTION_REQUEST|STAND_DOWN"},
            "DP09": {"kind": "enum CONSTRUCTION|ACCIDENT|CONGESTION|WEATHER|OTHER", "areaId": "id"},
            "DP11": {"onTrack": "enum ON_TRACK|DISRUPTED", "cause": "enum NONE|VEHICLE_BREAKDOWN|CREW_UNAVAILABLE|SITE_ACCESS|CREW_AVAILABLE",
                     "utilizationPct": "num 0..100", "downVehicleId": "id"},
            "DP10": {"toId": "id"}, "DP12": {"crewId": "id", "vehicleId": "id"}, "DP26": {"vehicleId": "id"},
            "DP13": {"vendorId": "id", "vehicleId": "id", "cost": "num 0..1000000", "key": "id"},
            "DP14": {"hours": "num 0..24", "partsUsed": "int 0..10000"},
            "DP15": {"charge": "num 0..1000000", "expense": "num 0..1000000", "expenseRef": "text"},
            "DP16": {"supplierId": "id", "qty": "int 1..10000", "amount": "num 0..1000000", "key": "id"},
            "DP17": {"toId": "id", "qty": "int 1..10000"},
            "DP18": {"outcome": "enum COMPLETED|CANCELLED|HELD",
                     "reason": "enum NONE|DISRUPTION_UNRESOLVED|REFUSAL_STANDING|EMERGENCY|AWAITING_PARTS|OTHER"},
            "DP19": {"customerId": "id"}},
 "bind": {"DP14": ["case.id", "dispatch.no"], "DP17": ["case.id", "issue.total"], "DP21": ["case.id", "refusal.no"]},
 "externalAuthorities": {
  "crews.certified": "the employer's certification register (refrigerant handling and electrical certificates held by each crew lead), kept by the service manager; set-up input, never written by a dispatcher",
  "fleet.ready": "the fleet management system's list of vehicles released for service (inspected and roadworthy); set-up input, never written by a dispatcher; a vehicle that breaks down during the case is added to fleet.down by DP13",
  "vendors.approved": "the approved repair vendor list kept by fleet management; set-up input, never written by a dispatcher",
  "suppliers.approved": "the approved supplier list kept by purchasing; set-up input, never written by a dispatcher"},
 "attestRoles": {"issue_slip": TECH}, "attestSigner": {"issue_slip": "@sched.crewId"},
 "approvers": {"DP13": [DSUP]},
 "recipients": {"DP03": "@wo.customerId", "DP06": "@sched.crewId", "DP26": "@sched.crewId", "DP07": "@case.owner", "DP08": {"$param": "toId"},
                "DP10": {"$param": "toId"}, "DP12": {"$param": "crewId"}, "DP13": {"$param": "vendorId"}, "DP16": {"$param": "supplierId"}},
 "repeatable": ["DP03", "DP05", "DP07", "DP08", "DP09", "DP10", "DP11", "DP12", "DP13", "DP16", "DP17", "DP20", "DP21", "DP26"],
 "requiresMessage": ["DP03", "DP06", "DP07", "DP08", "DP10", "DP12", "DP13", "DP16", "DP26"],
 "decides": {"DP02": (0, "priority", {"ROUTINE": "routine", "URGENT": "urgent"}),
             "DP11": (2, "onTrack", {"ON_TRACK": "on track", "DISRUPTED": "disrupted"}),
             "DP18": (5, "outcome", {"COMPLETED": "completed", "CANCELLED": "cancelled", "HELD": "held"})},
 "branch": {"DP12": "3:reassigned", "DP13": "3:repair arranged", "DP26": "3:reassigned"},
 "people": {"d1": (DSP, []), "d2": (DSP, []), "d3": (DSP, []), "d9": (DSP, []), "s1": (DSUP, []), "s2": (DSUP, []),
            "t1": (TECH, []), "t2": (TECH, []), "t3": (TECH, []), "t9": (TECH, [])},
 "dutyStates": {"G01": ["REQUEST_RECEIVED", "PRIORITY_SET", "RESOURCES_PLANNED", "SCHEDULED", "RESCHEDULED_AFTER_REFUSAL", "CUSTOMER_TOLD"],
                "G02": ["DISPATCHED", "ACKNOWLEDGED_EN_ROUTE", "HAZARD_ADVISED", "ON_TRACK", "DISRUPTED", "REASSIGNED", "STOOD_DOWN"],
                "G03": ["REPAIR_ARRANGED", "SUPPLIES_ORDERED", "SUPPLIES_ISSUED", "WORK_DONE", "RECORDED", "CLOSED"]},
 "dataObjects": [("Work order", True, ["G01", "G02", "G03"], ["caseId", "customerId", "jobType", "priority", "receivedAt", "state", "outcome", "heldReason"]),
                 ("Run schedule and dispatch log", True, ["G01", "G02"], ["crewId", "vehicleId", "slot", "dispatchNo", "dispatchedAt", "late", "ackNo", "track", "cause"]),
                 ("Hazard and radio log", True, ["G02"], ["hazardNo", "kind", "advisedNo", "relayTo", "relayAbout"]),
                 ("Supplies, repairs and charges", True, ["G03"], ["supplyKeys", "suppliesSpent", "stockOnHand", "issuedTotal", "repairKeys", "repairSpent", "charge", "expense", "partsUsed"])],
 "measures": [("urgent work orders dispatched inside the urgent window", "urgent dispatches not declared late / urgent dispatches", "higher"),
              ("crews dispatched with an unadvised hazard", "dispatches or reassignments while a hazard number was not advised (target 0)", "lower"),
              ("disruptions restored", "disrupted work orders reassigned or repaired and completed / disrupted work orders", "higher"),
              ("emergency calls refused", "emergency calls the system refused while a work order was open (target 0)", "lower")],
 "boundaries": ["A call to emergency services, a technician's refusal of an unsafe assignment and the customer's cancellation are never refused while the work order is open.",
                "No crew is dispatched while a hazard is unadvised, a refusal stands, the vehicle is down or the crew refused, is absent, off shift or uncertified for the work.",
                "Repairs need a supervisor's approval within the per-order limit; supplies are ordered within the limit and issued only against the crew lead's signed slip."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: Trinidad and Tobago rules for commercial vehicle dispatch, driver hours, radio licensing (TATT) "
                         "and the right to refuse unsafe work (Occupational Safety and Health Act 2004) are not confirmed from primary "
                         "text here (D8); the urgent window, the repair and supplies limits and the certification rule for repair and "
                         "installation work are the employer's own policy until counsel and the employer confirm them.")}
DPX["software"] = ["Computer aided dispatch software", "Global positioning system GPS software", "Routing software", "Scheduling software",
                   "Situation resource tracking software", "Microsoft Excel"]
assemble(DPX, dp)
DPX["guards"]["DP01"] = (["$actor in @staff.dispatchers", dp.PRESENT, CANON1("case.id"), CANON1("case.customerId"),
                          ids("staff.dispatchers"), ids("staff.supervisors"), ids("staff.all"), anylist("staff.absent"),
                          ids("customers.accounts"), ids("crews.onShift"), anylist("crews.certified"), ids("fleet.ready"),
                          ids("territory.members"), ids("territory.areas"), ids("vendors.approved"), ids("suppliers.approved")]
                         + real("setup.urgentMinutes", 5, 2880) + real("tariff.callOut", 0, 100000) + real("limits.repair", 0, 1000000)
                         + real("limits.supplies", 0, 1000000) + real("limits.maxQty", 1, 10000) + real("limits.expense", 0, 1000000)
                         + real("stock.onHand", 0, 100000))
DPX["guards"]["DP01"] += dp.workflow_absent(DPX, "DP01", keep=("staff.absent", "stock.onHand"))
DPX["guards"]["DP01"] += ["cancel.requested! OR cancel.requested=true", "refusal.standing! OR refusal.no>=1",
                          "refusal.by! OR " + textlist("refusal.by"), "refusal.no! OR refusal.no>=1"]
add_run_counters(DPX)

# ---- DP scenarios ----
DI = {"case": {"id": "wo-5101", "status": "NEW", "customerId": "cu-7"},
      "customers": {"accounts": ["cu-7", "cu-8"]},
      "staff": {"dispatchers": ["d1", "d2", "d3"], "supervisors": ["s1", "s2"], "all": ["d1", "d2", "d3", "d9", "s1", "s2"], "absent": []},
      "crews": {"onShift": ["t1", "t2", "t3"], "certified": ["t1", "t3"]},
      "fleet": {"ready": ["v-10", "v-11", "v-12"]},
      "territory": {"members": ["t1", "t2", "t3", "s1", "s2", "fi1"], "areas": ["north", "south"]},
      "vendors": {"approved": ["vr-garage"]}, "suppliers": {"approved": ["sp-parts"]},
      "tariff": {"callOut": 350}, "stock": {"onHand": 20},
      "limits": {"repair": 5000, "supplies": 3000, "maxQty": 200, "expense": 1000},
      "setup": {"urgentMinutes": 120}}
DOPEN = lambda by="d1": E("DP01", None, None, None, by)
DREQ = lambda prio="ROUTINE", job="MAINTENANCE", cust="cu-7", by="d1": E("DP02", {"customerId": cust, "jobType": job, "priority": prio}, None, None, by)
DTELL = lambda about="CONFIRMATION", to="cu-7", by="d1": E("DP03", {"about": about}, None, (to, "service request update"), by)
DPLAN = lambda cert=False, mat=4, by="d1": E("DP04", {"crewSize": 2, "certNeeded": cert, "vehicleClass": "VAN", "materials": mat}, None, None, by)
DSCHED = lambda crew="t2", veh="v-10", by="d1": E("DP05", {"crewId": crew, "vehicleId": veh, "slot": 540}, None, None, by)
DDISP = lambda to="t2", late=False, by="d1", at=None: E("DP06", {"late": late}, None, (to, "dispatch"), by, at)
DACK = lambda by="t2", to="d1": E("DP07", None, None, (to, "dispatch acknowledged"), by)
DSTAND = lambda old, by="d2": E("DP08", {"toId": old, "about": "STAND_DOWN"}, None, (old, "stood down: work order reassigned"), by)
DRELAY = lambda to="s1", about="WORK_ORDER_CHANGE", by="d2": E("DP08", {"toId": to, "about": about}, None, (to, "radio message"), by)
DHAZ = lambda kind="CONSTRUCTION", area="north": E("DP09", {"kind": kind, "areaId": area})
DADV = lambda to="t2", by="d1", msg=None: E("DP10", {"toId": to}, None, (msg or to, "traffic hazard"), by)
DMON = lambda track="ON_TRACK", cause="NONE", by="d1", down="none": E("DP11", {"onTrack": track, "cause": cause, "utilizationPct": 75, "downVehicleId": down}, None, None, by)
DSWAP = lambda veh="v-11", to="t2", by="d1": E("DP26", {"vehicleId": veh}, None, (to, "vehicle swap"), by)
DREASS = lambda crew="t3", veh="v-11", to=None, by="d1": E("DP12", {"crewId": crew, "vehicleId": veh}, None, (to or crew, "reassignment"), by)
DREP = lambda veh="v-10", cost=800, key="rp-1", vendor="vr-garage", by="d1", appr="s1": P._pad(E("DP13", {"vendorId": vendor, "vehicleId": veh, "cost": cost, "key": key}, None, (vendor, "vehicle repair"), by)) + ({"approval": appr},)
DDONE = lambda by="t2", parts=3: E("DP14", {"hours": 2.5, "partsUsed": parts}, ["job_sheet"], None, by)
DREC = lambda charge=350, expense=40, by="d1": E("DP15", {"charge": charge, "expense": expense, "expenseRef": "EXP-3"}, None, None, by)
DORDER = lambda qty=10, amount=250, key="po-1", to="sp-parts", by="d1": E("DP16", {"supplierId": "sp-parts", "qty": qty, "amount": amount, "key": key}, None, (to, "supply order"), by)
DISSUE = lambda to="t2", qty=4, by="d1": E("DP17", {"toId": to, "qty": qty}, ["issue_slip"], None, by)
DCLOSE = lambda outcome="COMPLETED", reason="NONE", by="d1": E("DP18", {"outcome": outcome, "reason": reason}, None, None, by)
DCANCEL = lambda cust="cu-7", by="d2": E("DP19", {"customerId": cust}, None, None, by)
DREFUSE = lambda by="t2": E("DP20", None, None, None, by)
DREVIEW = lambda by="s1": E("DP21", None, ["refusal_review"], None, by)
DCALL = lambda by="d2": E("DP22", None, None, ("emergency services", "crew member injured on site"), by)
DCLR = lambda by="s1": E("DP23", None, ["all_clear"], None, by)
DABS = lambda by="d2": E("DP24", None, None, (DSUP, "case owner absent"), by)
DHAND = lambda to="d3", by="s1": E("DP25", {"to": to}, None, None, by)

D_ROUTINE = "S1-routine-maintenance-planned-scheduled-supplied-hazard-advised-dispatched-on-track-done-recorded-completed"
D_URGENT = "S2-urgent-repair-disrupted-crew-unavailable-reassigned-done-completed"
D_REPAIR = "S3-vehicle-breakdown-repair-approved-same-crew-new-vehicle-completed"
D_CANCEL = "S4-customer-cancels-after-dispatch-crew-stood-down-cancelled"
D_REFUSE = "S5-scheduled-crew-refuses-reviewed-rescheduled-dispatched-completed"
D_LATE = "S6-urgent-dispatch-after-window-declared-late-held"
D_EMERG = "S7-emergency-call-twice-all-clear-held"
D_ABS = "S8-owner-absent-reported-handed-over-new-owner-closes"
D_EARLY = "S9-cancelled-before-open-closed-cancelled"
D_CANCEL2 = "S10-cancelled-before-dispatch-cancelled"
D_LATECANCEL = "S11-cancellation-after-work-done-still-completed"
D_NOACK = "S12-crew-never-acknowledges-reported-unavailable-reassigned-completed"

_d1 = timed([DOPEN(), DREQ(), DTELL(), DPLAN(), DORDER(), DSCHED(), DISSUE(), DHAZ(), DADV(), DDISP(), DACK(), DRELAY(), DMON(), DDONE(),
             DREC(), DTELL("COMPLETION"), DCLOSE()])
_d2 = timed([DOPEN(), DREQ("URGENT", "REPAIR"), DPLAN(True), DSCHED("t1"), DDISP("t1"), DACK("t1"), DMON("DISRUPTED", "CREW_UNAVAILABLE"),
             DREASS("t3", "v-11"), DSTAND("t1"), DACK("t3"), DMON(), DDONE("t3", 0), DREC(), DTELL("COMPLETION"), DCLOSE()])
_d3 = timed([DOPEN(), DREQ(), DPLAN(), DSCHED(), DDISP(), DACK(), DMON("DISRUPTED", "VEHICLE_BREAKDOWN", down="v-10"), DREP(), DSWAP("v-11"),
             DACK(), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()])
_d4 = timed([DOPEN(), DREQ(), DPLAN(), DSCHED(), DDISP(), DACK(), DCANCEL(), DRELAY("t2", "STAND_DOWN"), DCLOSE("CANCELLED")])
_d5 = timed([DOPEN(), DREQ(), DPLAN(), DSCHED("t2"), DREFUSE("t2"), DREVIEW(), DSCHED("t3"), DDISP("t3"), DACK("t3"), DDONE("t3", 0), DREC(),
             DTELL("COMPLETION"), DCLOSE()])
_d6 = timed([DOPEN(), DREQ("URGENT", "REPAIR"), DPLAN(True), DSCHED("t1"), DDISP("t1", True, at=200), DACK("t1"), DCLOSE("HELD", "OTHER")])
DPX["scenarios"] = [
 (D_ROUTINE, ["0:routine", "2:on track", "5:completed"], None, DI, _d1,
  [(6, {"issue.total": 4}), (9, {"wo.state": "DISPATCHED"}), (13, {"wo.state": "WORK_DONE"})],
  dict(CLOSEDC, **{"case.outcome": "COMPLETED", "records.charge": 350, "stock.onHand": 30, "hazard.advisedNo": 1}),
  [("cu-7", "service request update"), ("t2", "dispatch"), ("t2", "traffic hazard"), ("sp-parts", "supply order")]),
 (D_URGENT, ["0:urgent", "2:disrupted", "3:reassigned", "2:on track", "5:completed"], None, DI, _d2,
  [(6, {"wo.track": "DISRUPTED"}), (7, {"sched.crewId": "t3", "dispatch.no": 2})],
  dict(CLOSEDC, **{"case.outcome": "COMPLETED", "dispatch.crews": ["t1", "t3"], "dispatch.lateLog": [False]}),
  [("t1", "dispatch"), ("t3", "reassignment")]),
 (D_REPAIR, ["0:routine", "2:disrupted", "3:repair arranged", "3:reassigned", "5:completed"], None, DI, _d3,
  [(6, {"fleet.down": ["v-10"]}), (7, {"repair.vehicles": ["v-10"], "repair.spent": 800}), (8, {"sched.vehicleId": "v-11"})],
  dict(CLOSEDC, **{"case.outcome": "COMPLETED", "repair.decider": "s1"}), [("vr-garage", "vehicle repair"), ("t2", "vehicle swap")]),
 (D_CANCEL, ["0:routine", "5:cancelled"], None, DI, _d4, [(6, {"cancel.requested": True}), (7, {"relay.lastAbout": "STAND_DOWN"})],
  dict(CLOSEDC, **{"case.outcome": "CANCELLED"}), [("t2", "radio message")]),
 (D_REFUSE, ["0:routine", "5:completed"], None, DI, _d5,
  [(4, {"refusal.standing": True}), (5, {"refusal.standing": False}), (6, {"sched.crewId": "t3"})],
  dict(CLOSEDC, **{"case.outcome": "COMPLETED", "refusal.by": ["t2"], "sched.log": ["t2", "t3"]}), [("t3", "dispatch")]),
 (D_LATE, ["0:urgent", "5:held"], None, DI, _d6, [(4, {"dispatch.lateLog": [True]})],
  dict(CLOSEDC, **{"case.outcome": "HELD", "case.heldReason": "OTHER"}), [("t1", "dispatch")]),
 (D_EMERG, ["0:routine", "5:held"], None, DI, timed([DCALL("d2"), DOPEN(), DREQ(), DCALL("d3"), DCLR(), DCLOSE("HELD", "EMERGENCY")]),
  [(3, {"emergency.calls": 2}), (4, {"emergency.active": False})], dict(CLOSEDC, **{"case.outcome": "HELD", "emergency.calls": 2}),
  [("emergency services", "crew member injured on site")]),
 (D_ABS, ["0:routine", "5:held"], None, DI, timed([DOPEN(), DREQ(), DABS("d2"), DHAND("d3"), DPLAN(by="d3"), DCLOSE("HELD", "OTHER", "d3")]),
  [(2, {"staff.absent": ["d1"]}), (3, {"case.owner": "d3"})], dict(CLOSEDC, **{"case.outcome": "HELD", "case.closedBy": "d3"}),
  [(DSUP, "case owner absent")]),
 (D_EARLY, ["5:cancelled"], None, DI, timed([DCANCEL("cu-7", "d2"), DOPEN(), DCLOSE("CANCELLED")]), [(0, {"cancel.requested": True})],
  dict(CLOSEDC, **{"case.outcome": "CANCELLED"}), []),
 (D_CANCEL2, ["0:routine", "5:cancelled"], None, DI, timed([DOPEN(), DREQ(), DPLAN(), DSCHED(), DCANCEL(), DCLOSE("CANCELLED")]),
  [(4, {"cancel.requested": True})], dict(CLOSEDC, **{"case.outcome": "CANCELLED", "wo.state": "SCHEDULED"}), []),
 (D_LATECANCEL, ["0:routine", "5:completed"], None, DI,
  timed([DOPEN(), DREQ(), DPLAN(), DSCHED(), DDISP(), DACK(), DDONE(parts=0), DCANCEL(), DREC(), DTELL("COMPLETION"), DCLOSE()]),
  [(7, {"cancel.requested": True})], dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), [("cu-7", "service request update")]),
 (D_NOACK, ["0:routine", "2:disrupted", "3:reassigned", "5:completed"], None, DI,
  timed([DOPEN(), DREQ(), DPLAN(), DSCHED(), DDISP(), DMON("DISRUPTED", "CREW_UNAVAILABLE"), DREASS("t3", "v-10"), DSTAND("t2"), DACK("t3"),
         DDONE("t3", 0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
  [(5, {"wo.track": "DISRUPTED", "wo.state": "DISPATCHED"}), (6, {"sched.crewId": "t3"})],
  dict(CLOSEDC, **{"case.outcome": "COMPLETED", "dispatch.ackLog": ["t3"]}), [("t3", "reassignment")]),
]

# ---- DP negatives ----
DPX["negatives"] = []
dneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(DPX, nid, base, k, mut, cls, forbid)
dk = lambda sid, op, n=0: k_of(DPX, sid, op, n)
at_of = lambda sid, op, n=0: P._pad(scen(DPX, sid)[4][dk(sid, op, n)])[5]
for nid, init in [("urgent-window-as-text", {"setup.urgentMinutes": "120"}), ("urgent-window-absurd", {"setup.urgentMinutes": 1e9}),
                  ("urgent-window-missing", {"setup.urgentMinutes": DROP}), ("tariff-boolean", {"tariff.callOut": True}),
                  ("repair-limit-negative", {"limits.repair": -1}), ("supplies-limit-missing", {"limits.supplies": DROP}),
                  ("max-qty-zero", {"limits.maxQty": 0}), ("stock-as-text", {"stock.onHand": "20"}),
                  ("dispatchers-as-text", {"staff.dispatchers": "d1 d2"}), ("dispatchers-empty", {"staff.dispatchers": []}),
                  ("crews-as-text", {"crews.onShift": "t1"}), ("certified-as-text", {"crews.certified": "t1"}),
                  ("fleet-of-numbers", {"fleet.ready": [10, 11]}), ("territory-empty", {"territory.members": []}),
                  ("vendors-as-dict", {"vendors.approved": {"vr-garage": True}}), ("customer-capitalised", {"case.customerId": "CU-7"}),
                  ("absent-as-text", {"staff.absent": "d9"}),
                  ("dispatch-carried-in", {"wo.state": "DISPATCHED", "sched.crewId": "t2"}), ("work-done-carried-in", {"wo.state": "WORK_DONE"}),
                  ("hazard-advised-carried-in", {"hazard.advisedNo": 5}), ("fleet-down-carried-in", {"fleet.down": []}),
                  ("records-carried-in", {"records.charge": 350}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("refusal-standing-without-number", {"refusal.standing": True}), ("refusers-as-text", {"refusal.by": "t2", "refusal.no": 1}),
                  ("cancel-flag-false", {"cancel.requested": False})]:
    dneg(f"N-DP-DP01-setup-{nid}", D_ROUTINE, 0, {"init": init}, "GUARD")
dneg("N-DP-DP01-opened-by-unrostered-dispatcher", D_ROUTINE, 0, {"by": "d9"}, "GUARD")
dneg("N-DP-DP01-opened-by-absent-dispatcher", D_ROUTINE, 0, {"init": {"staff.absent": ["d1"]}}, "GUARD")
dneg("N-DP-DP01-opened-by-technician", D_ROUTINE, 0, {"by": "t1"}, "ACTOR")
k1d = lambda op, n=0: dk(D_ROUTINE, op, n)
dneg("N-DP-DP02-request-for-another-customer (wrong record)", D_ROUTINE, k1d("DP02"), {"params": {"customerId": "cu-8"}}, "GUARD")
dneg("N-DP-DP02-request-after-cancellation", D_EARLY, 2, {"event": DREQ()}, "GUARD")
dneg("N-DP-DP02-request-without-time", D_ROUTINE, k1d("DP02"), {"event": DREQ()}, None)
dneg("N-DP-DP02-by-unassigned-colleague", D_ROUTINE, k1d("DP02"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP03-message-to-another-customer (privacy)", D_ROUTINE, k1d("DP03"), {"event": DTELL(to="cu-8")}, "COMM")
dneg("N-DP-DP03-completion-before-work-done", D_ROUTINE, k1d("DP03"), {"params": {"about": "COMPLETION"}}, "GUARD")
dneg("N-DP-DP03-silent", D_ROUTINE, k1d("DP03"), {"event": E("DP03", {"about": "CONFIRMATION"}, None, None, "d1", at_of(D_ROUTINE, "DP03"))}, "COMM")
dneg("N-DP-DP03-by-unrostered-dispatcher", D_ROUTINE, k1d("DP03"), {"by": "d9"}, "GUARD")
dneg("N-DP-DP04-repair-without-certified-crew", D_URGENT, dk(D_URGENT, "DP04"), {"params": {"certNeeded": False}}, "GUARD")
dneg("N-DP-DP04-materials-over-maximum", D_ROUTINE, k1d("DP04"), {"params": {"materials": 201}}, "GUARD")
dneg("N-DP-DP04-plan-before-request", D_ROUTINE, k1d("DP02"), {"event": DPLAN()}, "GUARD")
dneg("N-DP-DP04-by-unassigned-colleague", D_ROUTINE, k1d("DP04"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP05-crew-off-shift", D_ROUTINE, k1d("DP05"), {"params": {"crewId": "t9"}}, "GUARD")
dneg("N-DP-DP05-uncertified-crew-on-repair", D_URGENT, dk(D_URGENT, "DP05"), {"params": {"crewId": "t2"}}, "GUARD")
dneg("N-DP-DP05-absent-crew", D_ROUTINE, k1d("DP05"), {"init": {"staff.absent": ["t2"]}}, "GUARD")
dneg("N-DP-DP05-vehicle-not-in-fleet", D_ROUTINE, k1d("DP05"), {"params": {"vehicleId": "v-99"}}, "GUARD")
dneg("N-DP-DP05-refuser-rescheduled", D_REFUSE, dk(D_REFUSE, "DP05", 1), {"params": {"crewId": "t2"}}, "GUARD")
dneg("N-DP-DP05-reschedule-without-refusal", D_ROUTINE, k1d("DP06"), {"event": DSCHED("t3")}, "GUARD")
dneg("N-DP-DP05-schedule-after-cancellation", D_CANCEL2, dk(D_CANCEL2, "DP05"), {"insert": DCANCEL()}, "GUARD")
dneg("N-DP-DP05-by-unassigned-colleague", D_ROUTINE, k1d("DP05"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP06-dispatch-with-unadvised-hazard", D_ROUTINE, k1d("DP06"), {"insert": DHAZ("ACCIDENT", "south")}, "GUARD")
dneg("N-DP-DP06-dispatch-to-refuser", D_REFUSE, dk(D_REFUSE, "DP05", 1), {"event": DDISP("t2")}, "GUARD")
dneg("N-DP-DP06-dispatch-while-refusal-standing", D_REFUSE, dk(D_REFUSE, "DP21"), {"event": DDISP("t2")}, "GUARD")
dneg("N-DP-DP06-dispatch-during-emergency", D_ROUTINE, k1d("DP06"), {"insert": DCALL("d3")}, "GUARD")
dneg("N-DP-DP06-dispatch-after-cancellation", D_CANCEL2, len(scen(DPX, D_CANCEL2)[4]) - 1, {"event": DDISP()}, "GUARD")
dneg("N-DP-DP06-urgent-late-not-declared", D_LATE, dk(D_LATE, "DP06"), {"params": {"late": False}}, "GUARD")
dneg("N-DP-DP06-in-time-declared-late", D_URGENT, dk(D_URGENT, "DP06"), {"params": {"late": True}}, "GUARD")
dneg("N-DP-DP06-routine-declared-late", D_ROUTINE, k1d("DP06"), {"params": {"late": True}}, "GUARD")
dneg("N-DP-DP06-dispatch-without-time", D_ROUTINE, k1d("DP06"), {"event": DDISP()}, None)
dneg("N-DP-DP06-dispatch-to-another-crew", D_ROUTINE, k1d("DP06"), {"event": DDISP("t3", at=at_of(D_ROUTINE, "DP06"))}, "COMM")
dneg("N-DP-DP06-dispatch-before-schedule", D_ROUTINE, k1d("DP05"), {"event": DDISP(at=at_of(D_ROUTINE, "DP05"))}, "GUARD")
dneg("N-DP-DP06-by-unassigned-colleague", D_ROUTINE, k1d("DP06"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP07-old-crew-acknowledges-after-reassignment", D_NOACK, dk(D_NOACK, "DP07"), {"by": "t2"}, "GUARD")
dneg("N-DP-DP14-done-before-acknowledgement-of-reassignment", D_NOACK, dk(D_NOACK, "DP07"), {"event": DDONE("t3", 0)}, "GUARD")
dneg("N-DP-DP07-ack-by-another-technician", D_ROUTINE, k1d("DP07"), {"by": "t3"}, "GUARD")
dneg("N-DP-DP07-ack-twice", D_ROUTINE, k1d("DP08"), {"event": DACK()}, "GUARD")
dneg("N-DP-DP07-ack-before-dispatch", D_ROUTINE, k1d("DP06"), {"event": DACK()}, "GUARD")
dneg("N-DP-DP07-ack-to-another-recipient", D_ROUTINE, k1d("DP07"), {"event": DACK(to="d2")}, "COMM")
dneg("N-DP-DP08-relay-outside-territory", D_ROUTINE, k1d("DP08"), {"event": DRELAY("x9")}, "GUARD")
dneg("N-DP-DP08-message-to-another-addressee", D_ROUTINE, k1d("DP08"), {"event": E("DP08", {"toId": "s1", "about": "WORK_ORDER_CHANGE"}, None, ("s2", "radio message"), "d2", at_of(D_ROUTINE, "DP08"))}, "COMM")
dneg("N-DP-DP08-stand-down-without-cancellation", D_ROUTINE, k1d("DP08"), {"event": DRELAY("t2", "STAND_DOWN")}, "GUARD")
dneg("N-DP-DP08-stand-down-to-another-crew", D_CANCEL, dk(D_CANCEL, "DP08"), {"event": DRELAY("t3", "STAND_DOWN")}, "GUARD")
dneg("N-DP-DP08-by-unrostered-dispatcher", D_ROUTINE, k1d("DP08"), {"by": "d9"}, "GUARD")
dneg("N-DP-DP09-hazard-outside-territory", D_ROUTINE, k1d("DP09"), {"params": {"areaId": "east"}}, "GUARD")
dneg("N-DP-DP10-advise-message-to-another-crew", D_ROUTINE, k1d("DP10"), {"event": DADV("t2", msg="t3")}, "COMM")
dneg("N-DP-DP10-advise-crew-off-shift", D_ROUTINE, k1d("DP10"), {"event": DADV("t9")}, "GUARD")
dneg("N-DP-DP10-advise-without-hazard", D_ROUTINE, k1d("DP09"), {"event": DADV()}, "GUARD")
dneg("N-DP-DP10-advise-twice", D_ROUTINE, k1d("DP06"), {"event": DADV()}, "GUARD")
dneg("N-DP-DP10-by-unrostered-dispatcher", D_ROUTINE, k1d("DP10"), {"by": "d9"}, "GUARD")
dneg("N-DP-DP11-on-track-with-cause", D_ROUTINE, k1d("DP11"), {"params": {"cause": "SITE_ACCESS"}}, "GUARD")
dneg("N-DP-DP11-disrupted-without-cause", D_ROUTINE, k1d("DP11"), {"params": {"onTrack": "DISRUPTED"}}, "GUARD")
dneg("N-DP-DP11-monitor-before-dispatch", D_ROUTINE, k1d("DP06"), {"event": DMON()}, "GUARD")
dneg("N-R3-SWEEP-DP11-on-track-with-broken-vehicle", D_REPAIR, dk(D_REPAIR, "DP13"), {"event": DMON()}, "GUARD")
dneg("N-DP-DP11-breakdown-names-another-vehicle", D_REPAIR, dk(D_REPAIR, "DP11"), {"params": {"downVehicleId": "v-12"}}, "GUARD")
dneg("N-DP-DP11-crew-report-takes-a-vehicle-out", D_URGENT, dk(D_URGENT, "DP11"), {"params": {"downVehicleId": "v-10"}}, "GUARD")
dneg("N-DP-DP11-by-unrostered-dispatcher", D_ROUTINE, k1d("DP11"), {"by": "d9"}, "GUARD")
k2d = lambda op, n=0: dk(D_URGENT, op, n)
dneg("N-DP-DP12-reassign-to-same-crew-after-crew-unavailable", D_URGENT, k2d("DP12"), {"params": {"crewId": "t1"}}, "GUARD")
dneg("N-DP-DP12-reassign-to-uncertified-crew", D_URGENT, k2d("DP12"), {"params": {"crewId": "t2"}}, "GUARD")
dneg("N-DP-DP12-reassign-to-off-shift-crew", D_URGENT, k2d("DP12"), {"params": {"crewId": "t9"}}, "GUARD")
dneg("N-DP-DP12-reassign-on-track-work", D_ROUTINE, k1d("DP14"), {"event": DREASS("t3", "v-11")}, "GUARD")
dneg("N-DP-DP12-reassign-to-refuser", D_URGENT, k2d("DP12"), {"init": {"refusal.by": ["t3"], "refusal.no": 1, "refusal.standing": False}}, "GUARD")
dneg("N-DP-DP12-reassign-while-refusal-standing", D_URGENT, k2d("DP12"), {"insert": DREFUSE("t2")}, "GUARD")
dneg("N-DP-DP12-reassign-message-to-another-crew", D_URGENT, k2d("DP12"), {"event": DREASS("t3", "v-11", to="t1")}, "COMM")
k3d = lambda op, n=0: dk(D_REPAIR, op, n)
dneg("N-DP-DP12-broken-vehicle-sent-before-repair", D_REPAIR, k3d("DP13"), {"event": DREASS("t3", "v-10")}, "GUARD")
dneg("N-DP-DP26-broken-vehicle-sent-again", D_REPAIR, k3d("DP26"), {"params": {"vehicleId": "v-10"}}, "GUARD")
dneg("N-DP-DP12-by-unassigned-colleague", D_URGENT, k2d("DP12"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP13-repair-of-placeholder-vehicle-none", D_URGENT, dk(D_URGENT, "DP12"), {"event": DREP("none")}, "GUARD")
dneg("N-DP-DP13-repair-over-limit", D_REPAIR, k3d("DP13"), {"params": {"cost": 5001}}, "GUARD")
dneg("N-DP-DP13-repair-vendor-not-approved", D_REPAIR, k3d("DP13"), {"event": DREP(vendor="vr-cousin")}, "GUARD")
dneg("N-DP-DP13-repair-without-approval", D_REPAIR, k3d("DP13"), {"approval": None}, None)
dneg("N-DP-DP13-repair-approved-by-absent-supervisor", D_REPAIR, k3d("DP13"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
dneg("N-DP-DP13-repair-of-another-vehicle", D_REPAIR, k3d("DP13"), {"params": {"vehicleId": "v-12"}}, "GUARD")
dneg("N-DP-DP13-repair-of-vehicle-not-reported-down", D_URGENT, k2d("DP12"), {"event": DREP("v-10")}, "GUARD")
dneg("N-DP-DP13-repair-twice", D_REPAIR, k3d("DP26"), {"event": DREP(key="rp-2")}, "GUARD")
dneg("N-DP-DP13-repair-message-to-another-vendor", D_REPAIR, k3d("DP13"), {"event": P._pad(E("DP13", {"vendorId": "vr-garage", "vehicleId": "v-10", "cost": 800, "key": "rp-1"}, None, ("vr-other", "vehicle repair"), "d1")) + ({"approval": "s1"},)}, "COMM")
dneg("N-DP-DP14-job-sheet-by-another-technician", D_ROUTINE, k1d("DP14"), {"by": "t3", "att": {"job_sheet": {"by": "t3"}}}, "GUARD")
dneg("N-DP-DP14-job-sheet-unsigned", D_ROUTINE, k1d("DP14"), {"att": {"job_sheet": None}}, "ATTEST")
dneg("N-DP-DP14-job-sheet-bound-to-another-dispatch", D_ROUTINE, k1d("DP14"), {"att": {"job_sheet": {"bind": {"case.id": "wo-5101", "dispatch.no": 7}}}}, "ATTEST")
dneg("N-DP-DP14-more-parts-than-issued", D_ROUTINE, k1d("DP14"), {"params": {"partsUsed": 5}}, "GUARD")
dneg("N-DP-DP14-done-while-disrupted", D_URGENT, k2d("DP12"), {"event": DDONE("t1", 0)}, "GUARD")
dneg("N-DP-DP14-done-before-acknowledgement", D_ROUTINE, k1d("DP07"), {"event": DDONE()}, "GUARD")
dneg("N-DP-DP15-charge-off-tariff", D_ROUTINE, k1d("DP15"), {"params": {"charge": 500}}, "GUARD")
dneg("N-DP-DP15-expense-over-limit", D_ROUTINE, k1d("DP15"), {"params": {"expense": 1001}}, "GUARD")
dneg("N-DP-DP15-record-before-work-done", D_ROUTINE, k1d("DP14"), {"event": DREC()}, "GUARD")
dneg("N-DP-DP15-by-unassigned-colleague", D_ROUTINE, k1d("DP15"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP16-supplier-not-approved", D_ROUTINE, k1d("DP16"), {"event": E("DP16", {"supplierId": "sp-cousin", "qty": 10, "amount": 250, "key": "po-1"}, None, ("sp-cousin", "supply order"), "d1")}, "GUARD")
dneg("N-DP-DP16-amount-over-limit", D_ROUTINE, k1d("DP16"), {"params": {"amount": 3001}}, "GUARD")
dneg("N-DP-DP16-quantity-over-maximum", D_ROUTINE, k1d("DP16"), {"params": {"qty": 201}}, "GUARD")
dneg("N-DP-DP16-replayed-order-key", D_ROUTINE, k1d("DP05"), {"event": DORDER(key="po-1")}, "GUARD")
dneg("N-DP-DP16-by-unrostered-dispatcher", D_ROUTINE, k1d("DP16"), {"by": "d9"}, "GUARD")
dneg("N-DP-DP17-issue-to-another-technician", D_ROUTINE, k1d("DP17"), {"params": {"toId": "t3"}}, "GUARD")
dneg("N-DP-DP17-issue-more-than-stock", D_ROUTINE, k1d("DP17"), {"params": {"qty": 31}}, "GUARD")
dneg("N-DP-DP17-slip-signed-by-another-technician", D_ROUTINE, k1d("DP17"), {"att": {"issue_slip": {"by": "t3"}}}, "ATTEST")
dneg("N-DP-DP17-slip-unsigned", D_ROUTINE, k1d("DP17"), {"att": {"issue_slip": None}}, "ATTEST")
dneg("N-DP-DP17-issue-before-schedule", D_ROUTINE, k1d("DP05"), {"event": DISSUE()}, "GUARD")
dneg("N-DP-DP17-by-unassigned-colleague", D_ROUTINE, k1d("DP17"), {"by": "d2"}, "GUARD")
kc = lambda op, n=0: dk(D_CANCEL, op, n)
dneg("N-DP-DP18-completed-without-work-done", D_ROUTINE, k1d("DP14"), {"event": DCLOSE()}, "GUARD")
dneg("N-DP-DP18-completed-without-records", D_ROUTINE, k1d("DP15"), {"event": DCLOSE()}, "GUARD")
dneg("N-DP-DP18-completed-without-customer-told", D_ROUTINE, k1d("DP18"), {"before": {k1d("DP03", 1): {"params": {"about": "ETA"}}}}, "GUARD")
dneg("N-DP-DP18-completed-during-emergency", D_ROUTINE, k1d("DP18"), {"insert": DCALL("d3")}, "GUARD")
dneg("N-DP-DP18-completed-with-unadvised-hazard", D_ROUTINE, k1d("DP18"), {"insert": DHAZ("WEATHER", "south")}, "GUARD")
dneg("N-DP-DP18-completed-with-refusal-standing", D_ROUTINE, k1d("DP18"), {"insert": DREFUSE("t3")}, "GUARD")
dneg("N-DP-DP18-cancelled-without-stand-down", D_CANCEL, kc("DP08"), {"event": DCLOSE("CANCELLED")}, "GUARD")
dneg("N-DP-DP18-cancelled-without-customer-cancellation", D_ROUTINE, k1d("DP05"), {"event": DCLOSE("CANCELLED")}, "GUARD")
dneg("N-DP-DP18-cancelled-after-work-done", D_LATECANCEL, len(scen(DPX, D_LATECANCEL)[4]) - 1, {"params": {"outcome": "CANCELLED"}}, "GUARD")
dneg("N-DP-DP18-held-without-reason", D_LATE, dk(D_LATE, "DP18"), {"params": {"reason": "NONE"}}, "GUARD")
dneg("N-DP-DP18-closed-by-unassigned-colleague", D_ROUTINE, k1d("DP18"), {"by": "d2"}, "GUARD")
dneg("N-DP-DP18-close-twice", D_ROUTINE, len(_d1), {"event": DCLOSE()}, "REPEAT")
dneg("N-DP-DP19-cancel-for-another-customer", D_CANCEL, kc("DP19"), {"params": {"customerId": "cu-8"}}, "GUARD")
dneg("N-DP-DP19-by-absent-dispatcher", D_CANCEL, kc("DP19"), {"init": {"staff.absent": ["d2"]}}, "GUARD")
dneg("N-DP-DP19-after-close", D_ROUTINE, len(_d1), {"event": DCANCEL()}, "PRE")
kr = lambda op, n=0: dk(D_REFUSE, op, n)
dneg("N-DP-DP20-same-technician-refuses-twice", D_REFUSE, kr("DP21"), {"event": DREFUSE("t2")}, "GUARD")
dneg("N-DP-DP20-after-close", D_REFUSE, len(_d5), {"event": DREFUSE("t3")}, "PRE")
dneg("N-DP-DP21-review-without-refusal", D_ROUTINE, 1, {"event": DREVIEW()}, "GUARD")
dneg("N-DP-DP21-review-by-dispatcher", D_REFUSE, kr("DP21"), {"by": "d1", "att": {"refusal_review": {"by": "d1"}}}, "ACTOR")
dneg("N-DP-DP21-review-unsigned", D_REFUSE, kr("DP21"), {"att": {"refusal_review": None}}, "ATTEST")
dneg("N-DP-DP21-review-bound-to-another-refusal", D_REFUSE, kr("DP21"), {"att": {"refusal_review": {"bind": {"case.id": "wo-5101", "refusal.no": 2}}}}, "ATTEST")
dneg("N-DP-DP21-review-by-absent-supervisor", D_REFUSE, kr("DP21"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
ke2 = lambda op, n=0: dk(D_EMERG, op, n)
dneg("N-DP-DP22-after-close", D_EMERG, len(scen(DPX, D_EMERG)[4]), {"event": DCALL()}, "PRE")
dneg("N-DP-DP22-silent-call", D_EMERG, 0, {"event": E("DP22", None, None, None, "d2", 0)}, "COMM")
dneg("N-DP-DP22-call-to-another-recipient", D_EMERG, 0, {"event": E("DP22", None, None, (DSUP, "help"), "d2", 0)}, "COMM")
dneg("N-DP-DP23-all-clear-by-dispatcher", D_EMERG, ke2("DP23"), {"by": "d1", "att": {"all_clear": {"by": "d1"}}}, "ACTOR")
dneg("N-DP-DP23-all-clear-unsigned", D_EMERG, ke2("DP23"), {"att": {"all_clear": None}}, "ATTEST")
dneg("N-DP-DP23-all-clear-bound-to-earlier-call", D_EMERG, ke2("DP23"), {"att": {"all_clear": {"bind": {"case.id": "wo-5101", "emergency.calls": 1}}}}, "ATTEST")
dneg("N-DP-DP23-all-clear-without-emergency", D_ROUTINE, 1, {"event": DCLR()}, "GUARD")
dneg("N-DP-DP23-all-clear-by-absent-supervisor", D_EMERG, ke2("DP23"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
kb2 = lambda op, n=0: dk(D_ABS, op, n)
dneg("N-DP-DP24-owner-reports-self-absent", D_ABS, kb2("DP24"), {"by": "d1"}, "GUARD")
dneg("N-DP-DP24-reported-by-unrostered-person", D_ABS, kb2("DP24"), {"by": "d9"}, "GUARD")
dneg("N-DP-DP24-absence-to-another-recipient", D_ABS, kb2("DP24"), {"event": E("DP24", None, None, ("cu-7", "case owner absent"), "d2")}, "COMM")
dneg("N-DP-DP24-reported-twice", D_ABS, kb2("DP25"), {"event": DABS("d3")}, "GUARD")
dneg("N-DP-DP04-absent-owner-acts", D_ABS, kb2("DP25"), {"event": DPLAN(by="d1")}, "GUARD")
dneg("N-DP-DP25-handover-to-absent-person", D_ABS, kb2("DP25"), {"params": {"to": "d1"}}, "GUARD")
dneg("N-DP-DP25-handover-to-technician", D_ABS, kb2("DP25"), {"params": {"to": "t1"}}, "GUARD")
dneg("N-DP-DP25-handover-by-dispatcher", D_ABS, kb2("DP25"), {"by": "d2"}, "ACTOR")
dneg("N-DP-DP25-handover-by-absent-supervisor", D_ABS, kb2("DP25"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
dneg("N-DP-DP04-old-colleague-after-handover", D_ABS, kb2("DP04"), {"by": "d2"}, "GUARD")

DPX["knownLimitations"] = [
 {"id": "KL-DP-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-5032.00 is covered; one work order, one crew lead (the crew is named by its lead) and one vehicle at a time per case; multi-crew jobs, r5: the planned vehicle class and crew size (DP04) are recorded as the plan but not matched against the vehicle or crew scheduled (the fleet class register and crew membership are not in the set-up; a crew is named by its lead), multi-day runs, route optimisation across work orders and fuel and mileage records are not modelled. Hazards come from the traffic and dispatch feed (DP09) and are advised by number to each crew lead (DP10); r3 (coordinator ruling on A2): a lead is advised of the latest hazard before any dispatch call to it (DP06, DP12), before it reads back and moves (DP07) and before a COMPLETED close (DP18); an advisory of the latest number is taken to carry the earlier open hazards, and route geometry is not checked. A reassignment does not carry a late flag of its own."},
 {"id": "KL-DP-SEEDED-STATE", "severity": "minor", "description": "The customer accounts, rosters, the crews on shift and their certification list, the ready fleet, the territory's channel members and areas, approved vendors and suppliers, the tariff, the limits, the stock on hand and the attendance feed (staff.absent) are trusted set-up inputs; DP01 type-checks and bounds them (first id canonical) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical."},
 {"id": "KL-DP-EMERGENCY", "severity": "minor", "description": "DP22 (call emergency services) is open to any dispatcher, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops dispatch (DP06), r5: read-back and moving (DP07) and supplies issue (DP17), reassignment (DP12) and a COMPLETED close; the job sheet (DP14) of work already done stays recordable until a rostered supervisor gives a signed all-clear bound to the call count (DP23). Field staff call through their own phones as well."},
 {"id": "KL-DP-REFUSAL", "severity": "minor", "description": "A field technician's refusal of an unsafe assignment (DP20) is open to any technician in every status but CLOSED; it stops dispatch and reassignment for everyone until a supervisor reviews it (DP21, signed, bound to the refusal number), and the refusing technician is never scheduled, dispatched or reassigned on this work order. A scheduled crew that refused may be replaced by rescheduling (DP05). A work order with a standing refusal closes only HELD or CANCELLED."},
 {"id": "KL-DP-MONEY", "severity": "minor", "description": "Repairs need a present supervisor's approval and stay within the per-order repair limit less what was spent, keyed once; supplies are ordered within the supplies limit less what was spent, keyed once, and counted into stock on order (delivery confirmation is outside the model); issues to a crew lead are bounded by stock on hand less what was issued and signed for by that lead; r5: parts used on a job sheet are bounded by what was issued to the reporting lead (issue.current, reset when the scheduled lead changes), and parts left with a replaced lead are disclosed in the record (records.withReplacedLeads); their return is outside the model. The charge is the tariff's call-out fee."},
 {"id": "KL-DP-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from DP24 (a present colleague reports the owner absent to the supervisor); an absent person cannot act and an absent crew lead cannot be scheduled or dispatched. A scheduled crew lead who is on the attendance feed is replaced by rescheduling (DP05). When the owner is absent any rostered present colleague may act and a supervisor hands the work order over (DP25). Closing needs no supervisor and always has a HELD outcome with a stated reason."},
 {"id": "KL-DP-HELD", "severity": "minor", "description": "A HELD close (DP18) records its reason and needs no stand-down; recalling a crew still out on a held work order is the supervisor's instruction relayed by radio (DP08 SUPERVISOR_INSTRUCTION), which the model does not enforce. A vehicle that breaks down before dispatch is replaced by the next run schedule, not modelled here; r5: a lead replaced by a reassignment is stood down by radio (DP08 STAND_DOWN) before another reassignment and before a COMPLETED or CANCELLED close (not required for HELD); one reported down during the case (DP11) is never sent again in this case, repaired or not (DP13 is optional). r2: a crew moved off the work order by a reassignment never gets it back in this case (reassign.from), whatever the cause; after an emergency call during a dispatch (all-clear given) the work may be reassigned without a monitoring entry. r4: a crew reported unavailable on a dispatch returns ON_TRACK only by an explicit CREW_AVAILABLE entry and is never re-sent by DP12 on that dispatch, whatever was entered later; once available again, a later disruption on the same dispatch is handled by another crew (the model cannot order entries, so it does not re-send that crew)."},
 {"id": "KL-DP-CANCEL", "severity": "minor", "description": "The customer's cancellation (DP19) is taken by phone by any present dispatcher for the case's own customer, also before the case opens; the model trusts that the caller is the customer (a cancellation only stops work). After dispatch a CANCELLED close needs the crew stood down by radio (DP08 STAND_DOWN to the scheduled crew lead); r3: a stand-down is final (later relays are stand-downs only). Work physically done before a late cancellation is still reported (DP14) until the crew is stood down; the model cannot see when the work was physically done, so a job sheet sent between the cancellation and the stand-down is trusted as the crew lead's signed record."},
 {"id": "KL-DP-LAW", "severity": "minor", "boundary": "LAW", "description": "Driver hours, radio licensing and occupational safety rules (Trinidad and Tobago: Occupational Safety and Health Act 2004, TATT licensing, not verified here) are rules of law; KEY checks the recorded facts against the set-up values and does not judge legal sufficiency."},
]
DPX["lintWaivers"] = []
DPX["corpusWaivers"] = []


# ===================================================================== r2: AUDIT-A1-D301-r1 (DP)
# One negative per REJECT control (N-R2-<control id>) and one positive per liveness control (R2-<control id>), built as the
# attacker's fixtures were, plus R2-SWEEP controls for the class swept across the other ops.
_std = [DOPEN(), DREQ(), DPLAN(), DSCHED()]
R2_D = {
 "R2-DP-AC06-breakdown-after-on-track": timed(_std + [DDISP(), DACK(), DMON(), DMON("DISRUPTED", "VEHICLE_BREAKDOWN", down="v-10"),
                                                      DSWAP("v-11"), DACK(), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
 "R2-DP-AC06-crew-injured-after-on-track": timed(_std + [DDISP(), DACK(), DMON(), DCALL("d2"), DCLR(), DREASS("t3", "v-10"), DSTAND("t2"), DACK("t3"),
                                                         DDONE("t3", 0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
 "R2-DP-AC09-advise-new-crew": timed(_std + [DHAZ("ACCIDENT"), DADV("t2"), DREFUSE("t2"), DREVIEW(), DSCHED("t3"), DADV("t3"),
                                             DDISP("t3"), DACK("t3"), DDONE("t3", 0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
 "R2-DP-AC09-reassigned-crew-advise": timed(_std + [DHAZ("ACCIDENT"), DADV("t2"), DDISP(), DMON("DISRUPTED", "CREW_UNAVAILABLE"),
                                                    DADV("t3"), DREASS("t3", "v-11"), DSTAND("t2"), DACK("t3"), DDONE("t3", 0), DREC(),
                                                    DTELL("COMPLETION"), DCLOSE()]),
 "R2-SWEEP-standdown-then-cancelled": timed(_std + [DDISP(), DACK(), DCANCEL(), DRELAY("t2", "STAND_DOWN"), DCLOSE("CANCELLED")]),
 "R2-SWEEP-second-disruption-to-third-crew": timed(_std + [DDISP(), DMON("DISRUPTED", "CREW_UNAVAILABLE"), DREASS("t3", "v-11"), DSTAND("t2"),
                                                           DMON("DISRUPTED", "SITE_ACCESS"), DREASS("t1", "v-12"), DSTAND("t3"), DACK("t1"), DDONE("t1", 0),
                                                           DREC(), DTELL("COMPLETION"), DCLOSE()]),
 "R2-SWEEP-cancel-before-ack": timed(_std + [DDISP(), DCANCEL(), DRELAY("t2", "STAND_DOWN"), DCLOSE("CANCELLED")]),
}
_fin = {"R2-SWEEP-standdown-then-cancelled": "CANCELLED", "R2-SWEEP-cancel-before-ack": "CANCELLED"}
_br = {"R2-DP-AC06-breakdown-after-on-track": ["0:routine", "2:on track", "2:disrupted", "3:reassigned", "5:completed"],
       "R2-DP-AC06-crew-injured-after-on-track": ["0:routine", "2:on track", "3:reassigned", "5:completed"],
       "R2-DP-AC09-advise-new-crew": ["0:routine", "5:completed"],
       "R2-DP-AC09-reassigned-crew-advise": ["0:routine", "2:disrupted", "3:reassigned", "5:completed"],
       "R2-SWEEP-standdown-then-cancelled": ["0:routine", "5:cancelled"], "R2-SWEEP-cancel-before-ack": ["0:routine", "5:cancelled"],
       "R2-SWEEP-second-disruption-to-third-crew": ["0:routine", "2:disrupted", "3:reassigned", "5:completed"]}
for sid, evs in R2_D.items():
    DPX["scenarios"].append((sid, _br[sid], None, DI, evs, [(len(evs) - 1, {"case.status": "CLOSED"})],
                             dict(CLOSEDC, **{"case.outcome": _fin.get(sid, "COMPLETED")}), None))
_ws = "R2-SWEEP-standdown-then-cancelled"
dneg("N-R2-DP-AC07-work-after-standdown", _ws, len(R2_D[_ws]) - 1, {"event": DDONE(parts=0)}, "GUARD")
dneg("N-R2-DP-AC07-ack-after-standdown", "R2-SWEEP-cancel-before-ack", len(R2_D["R2-SWEEP-cancel-before-ack"]) - 1, {"event": DACK()}, "GUARD")
dneg("N-R2-DP-AC07-ack-under-standing-refusal", D_ROUTINE, k1d("DP07"), {"insert": DREFUSE("t2")}, "GUARD")
dneg("N-R2-DP-AC09-reschedule-new-crew-unadvised", "R2-DP-AC09-advise-new-crew", dk("R2-DP-AC09-advise-new-crew", "DP10", 1),
     {"event": DDISP("t3")}, "GUARD")
dneg("N-R2-DP-AC09-unavailable-crew-returns", "R2-SWEEP-second-disruption-to-third-crew",
     dk("R2-SWEEP-second-disruption-to-third-crew", "DP12", 1), {"event": DREASS("t2", "v-12")}, "GUARD")
# sweeps
dneg("N-R2-SWEEP-DP17-issue-after-cancellation", _ws, dk(_ws, "DP08"), {"event": DISSUE()}, "GUARD")
dneg("N-R2-SWEEP-DP17-issue-to-refuser", D_ROUTINE, k1d("DP17"), {"insert": DREFUSE("t2")}, "GUARD")
dneg("N-R2-SWEEP-DP14-refuser-reports-work", D_ROUTINE, k1d("DP14"), {"insert": DREFUSE("t2")}, "GUARD")
dneg("N-R3-DP-AC09-reassign-message-before-advice", "R2-DP-AC09-reassigned-crew-advise",
     dk("R2-DP-AC09-reassigned-crew-advise", "DP10", 1), {"event": DREASS("t3", "v-11")}, "GUARD")
dneg("N-R2-SWEEP-DP07-reassigned-crew-moves-unadvised", "R2-DP-AC09-reassigned-crew-advise",
     dk("R2-DP-AC09-reassigned-crew-advise", "DP07"), {"insert": DHAZ("WEATHER", "south")}, "GUARD")
dneg("N-R2-SWEEP-DP18-completed-with-latest-hazard-unadvised", D_ROUTINE, k1d("DP18"), {"insert": DHAZ("WEATHER", "south")}, "GUARD")
dneg("N-R2-SWEEP-DP10-same-crew-advised-twice", "R2-DP-AC09-advise-new-crew", dk("R2-DP-AC09-advise-new-crew", "DP06"),
     {"event": DADV("t3")}, "GUARD")
dneg("N-R2-SWEEP-DP12-reassign-on-track-without-emergency", D_ROUTINE, k1d("DP14"), {"event": DREASS("t3", "v-11")}, "GUARD")
dneg("N-R2-SWEEP-DP12-reassign-during-active-emergency", "R2-DP-AC06-crew-injured-after-on-track",
     dk("R2-DP-AC06-crew-injured-after-on-track", "DP23"), {"event": DREASS("t3", "v-10")}, "GUARD")

# ===================================================================== r3: AUDIT-A2-D301-r2 (DP)
R3_D = {
 "R3-DP-AC06-breakdown-after-site-disruption": (["0:routine", "2:disrupted", "3:repair arranged", "3:reassigned", "5:completed"],
     timed(_std + [DDISP(), DACK(), DMON("DISRUPTED", "SITE_ACCESS"), DMON("DISRUPTED", "VEHICLE_BREAKDOWN", down="v-10"), DREP(),
                   DSWAP("v-11"), DACK(), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()])),
 "R3-DP-AC06-disruption-cleared-same-crew": (["0:routine", "2:disrupted", "2:on track", "5:completed"],
     timed(_std + [DDISP(), DACK(), DMON("DISRUPTED", "SITE_ACCESS"), DMON(), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()])),
 "R3-DP-AC07-jobsheet-after-late-cancel": (["0:routine", "5:completed"],
     timed(_std + [DDISP(), DACK(), DCANCEL(), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()])),
}
for sid, (br, evs) in R3_D.items():
    DPX["scenarios"].append((sid, br, None, DI, evs, [(len(evs) - 1, {"case.status": "CLOSED"})],
                             dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), None))
_bk = "R3-DP-AC06-breakdown-after-site-disruption"
dneg("N-R3-SWEEP-DP26-broken-vehicle-after-site-disruption", _bk, dk(_bk, "DP13"), {"event": DSWAP("v-10")}, "GUARD")
dneg("N-R3-SWEEP-DP14-done-with-broken-vehicle", _bk, dk(_bk, "DP13"), {"event": DDONE(parts=0)}, "GUARD")
dneg("N-R3-SWEEP-DP08-work-order-change-after-stand-down", "R2-SWEEP-standdown-then-cancelled",
     dk("R2-SWEEP-standdown-then-cancelled", "DP18"), {"event": DRELAY("s1")}, "GUARD")
dneg("N-R3-SWEEP-DP06-rescheduled-crew-dispatched-unadvised", "R2-DP-AC09-advise-new-crew",
     dk("R2-DP-AC09-advise-new-crew", "DP10", 1), {"event": DDISP("t3")}, "GUARD")


# ===================================================================== r4: AUDIT-A3-D301-r3 (DP)
_ua = "R4-SWEEP-unavailable-crew-back-by-explicit-availability"
DPX["scenarios"].append((_ua, ["0:routine", "2:disrupted", "2:on track", "5:completed"], None, DI,
                         timed(_std + [DDISP(), DACK(), DMON("DISRUPTED", "CREW_UNAVAILABLE"), DMON("DISRUPTED", "SITE_ACCESS"),
                                       DMON("ON_TRACK", "CREW_AVAILABLE"), DDONE(parts=0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
                         [(8, {"wo.cause": "CREW_AVAILABLE"})], dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), None))
DPX["scenarios"].append(("R4-SWEEP-unavailable-crew-replaced-after-breakdown", ["0:routine", "2:disrupted", "3:reassigned", "5:completed"],
                         None, DI, timed(_std + [DDISP(), DMON("DISRUPTED", "CREW_UNAVAILABLE"),
                                                 DMON("DISRUPTED", "VEHICLE_BREAKDOWN", down="v-10"), DREASS("t3", "v-11"), DSTAND("t2"), DACK("t3"),
                                                 DDONE("t3", 0), DREC(), DTELL("COMPLETION"), DCLOSE()]),
                         [(7, {"fleet.down": ["none", "v-10"]})], dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), None))
_rb = "R4-SWEEP-unavailable-crew-replaced-after-breakdown"
dneg("N-R4-DP-AC09-unavailable-laundered-site", _ua, dk(_ua, "DP11", 2), {"event": DREASS("t2", "v-11")}, "GUARD")
dneg("N-R6-SWEEP-DP26-unavailable-lead-sent-on-with-other-vehicle", _ua, dk(_ua, "DP11", 2), {"event": DSWAP("v-11")}, "GUARD")
dneg("N-R4-DP-AC09-unavailable-laundered-breakdown", _rb, dk(_rb, "DP12"), {"params": {"crewId": "t2"}, "event": DREASS("t2", "v-11")}, "GUARD")
dneg("N-R4-SWEEP-DP11-on-track-without-availability-entry", _ua, dk(_ua, "DP11", 2), {"params": {"cause": "NONE"}}, "GUARD")
dneg("N-R4-SWEEP-DP14-unavailable-crew-reports-before-availability", _ua, dk(_ua, "DP11", 2), {"event": DDONE(parts=0)}, "GUARD")
dneg("N-R4-SWEEP-DP11-availability-entry-while-disrupted", _ua, dk(_ua, "DP11", 2), {"params": {"onTrack": "DISRUPTED"}}, "GUARD")


# ===================================================================== r5: review round 1 HOLD (opus, sonnet) sweeps (DP)
_ri = "R2-DP-AC06-crew-injured-after-on-track"
dneg("N-R5-SWEEP-DP07-read-back-during-emergency", D_ROUTINE, k1d("DP07"), {"insert": DCALL("d3")}, "GUARD")
dneg("N-R5-SWEEP-DP17-issue-during-emergency", D_ROUTINE, k1d("DP17"), {"insert": DCALL("d3")}, "GUARD")
dneg("N-R5-SWEEP-DP08-stand-down-to-lead-never-replaced", D_ROUTINE, k1d("DP08"), {"event": DRELAY("t3", "STAND_DOWN")}, "GUARD")
_sd = "R5-SWEEP-replaced-lead-told-before-next-reassignment"
DPX["scenarios"].append((_sd, ["0:routine", "2:disrupted", "3:reassigned", "5:completed"], None, DI,
                         timed(_std + [DDISP(), DMON("DISRUPTED", "CREW_UNAVAILABLE"), DREASS("t3", "v-11"), DMON("DISRUPTED", "SITE_ACCESS"),
                                       DSTAND("t2"), DREASS("t1", "v-12"), DSTAND("t3"), DACK("t1"), DDONE("t1", 0), DREC(),
                                       DTELL("COMPLETION"), DCLOSE()]),
                         [(9, {"sched.crewId": "t1"})], dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), None))
dneg("N-R5-SWEEP-DP12-second-reassignment-before-replaced-lead-told", _sd, dk(_sd, "DP08"), {"event": DREASS("t1", "v-12")}, "GUARD")
_late = "R5-SWEEP-replaced-lead-stood-down-before-close"
DPX["scenarios"].append((_late, ["0:urgent", "2:disrupted", "3:reassigned", "2:on track", "5:completed"], None, DI,
                         timed([DOPEN(), DREQ("URGENT", "REPAIR"), DPLAN(True), DSCHED("t1"), DDISP("t1"), DACK("t1"),
                                DMON("DISRUPTED", "CREW_UNAVAILABLE"), DREASS("t3", "v-11"), DACK("t3"), DMON(), DDONE("t3", 0), DREC(),
                                DTELL("COMPLETION"), DSTAND("t1"), DCLOSE()]),
                         [(13, {"relay.lastAbout": "STAND_DOWN"})], dict(CLOSEDC, **{"case.outcome": "COMPLETED"}), None))
dneg("N-R5-SWEEP-DP18-completed-replaced-lead-never-told", _late, dk(_late, "DP08"), {"event": DCLOSE()}, "GUARD")
dneg("N-R5-SWEEP-DP08-replaced-lead-sent-work-instead-of-stand-down", _late, dk(_late, "DP08"), {"event": DRELAY("t1", "WORK_ORDER_CHANGE")}, "GUARD")
dneg("N-R5-SWEEP-DP14-parts-issued-to-replaced-lead", "R2-DP-AC09-reassigned-crew-advise", dk("R2-DP-AC09-reassigned-crew-advise", "DP14"),
     {"params": {"partsUsed": 1}}, "GUARD")

# ===================================================================== r6: known limitations rewritten as whole sentences (delta review, sonnet 4)
kl_set(DPX, "KL-DP-CORE", (
    "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-5032.00 is covered. A case holds one work "
    "order, one crew lead (the crew is named by its lead) and one vehicle at a time. Multi-crew jobs, multi-day runs, route "
    "optimisation across work orders and fuel and mileage records are not modelled. The planned vehicle class and crew size (DP04) "
    "are recorded as the plan but are not matched against the vehicle or crew scheduled, because the fleet class register and crew "
    "membership are not set-up inputs. Hazards come from the traffic and dispatch feed (DP09) and are advised by number to each "
    "crew lead (DP10). A lead is advised of the latest hazard before any dispatch call to it (DP06, DP12, DP26), before it reads "
    "back and moves (DP07) and before a COMPLETED close (DP18); an advisory of the latest number is taken to carry the earlier "
    "open hazards, and route geometry is not checked. A reassignment or vehicle swap does not carry a late flag of its own."))
kl_set(DPX, "KL-DP-EMERGENCY", (
    "DP22 (call emergency services) is open to any dispatcher, assigned or not, rostered or not, present or not, in every status "
    "except CLOSED, with no attestation, approval, qualification, timer or set-up field; it is repeatable and every caller and "
    "time is logged. It opens an active emergency that stops dispatch (DP06), read-back and moving (DP07), reassignment (DP12), "
    "vehicle swap (DP26), supplies issue (DP17) and a COMPLETED close until a rostered supervisor gives a signed all-clear bound to "
    "the call count (DP23); DP22's guard note names exactly these steps. The job sheet of work already done (DP14) is not stopped "
    "by an emergency. Field staff also call through their own phones."))
kl_set(DPX, "KL-DP-MONEY", (
    "Repairs need a present supervisor's approval and stay within the per-order repair limit less what was spent, keyed once. "
    "Supplies are ordered within the supplies limit less what was spent, keyed once, and counted into stock on order; delivery "
    "confirmation is outside the model. Issues to a crew lead are bounded by stock on hand less what was issued, and the lead signs "
    "for them. Parts used on a job sheet are bounded by what was issued to the reporting lead (issue.current). That count moves to "
    "the parts left with replaced leads (issue.carried, disclosed in records.withReplacedLeads) only when the lead changes, by a "
    "reschedule (DP05) or a reassignment to another lead (DP12); a vehicle swap for the same lead (DP26) keeps it. The return of "
    "parts left with a replaced lead is outside the model. The charge is the tariff's call-out fee."))
kl_set(DPX, "KL-DP-HELD", (
    "A HELD close (DP18) records its reason and needs no stand-down; recalling a crew still out on a held work order is the "
    "supervisor's instruction relayed by radio (DP08), which the model does not enforce. A lead replaced by a reassignment to "
    "another lead (DP12) is stood down by radio (DP08 STAND_DOWN, the only message that lead may receive) before another "
    "reassignment, before a vehicle swap and before a COMPLETED or CANCELLED close; a vehicle swap for the same lead (DP26) "
    "replaces nobody. A crew moved off the work order by a reassignment never gets it back in this case (reassign.from), whatever "
    "the cause. A vehicle that breaks down before dispatch is replaced in the next run schedule, which is not modelled here. A "
    "vehicle reported down during the case (DP11) is never sent again in this case, repaired or not; the repair (DP13) is "
    "optional. After an emergency call during a dispatch (all-clear given) the work may be reassigned or the vehicle swapped "
    "without a monitoring entry. A lead reported unavailable on a dispatch returns ON_TRACK only by an explicit CREW_AVAILABLE "
    "entry, whatever was entered later, and is never sent on again on that dispatch by DP12 or DP26; once available again, a "
    "later disruption on that dispatch is handled by another lead, because the model cannot order the entries."))
kl_set(DPX, "KL-DP-CANCEL", (
    "The customer's cancellation (DP19) is taken by phone by any present dispatcher for the case's own customer, also before the "
    "case opens; the model trusts that the caller is the customer, since a cancellation only stops work. After a cancellation "
    "every radio relay is a stand-down, and the leads stood down since the cancellation are kept per lead (relay.afterCancel). A "
    "CANCELLED close after dispatch needs the lead on the work stood down, and a replaced lead stood down too. Work physically "
    "done before a late cancellation is still reported (DP14) until that lead itself is stood down; a stand-down of another lead "
    "never refuses it. The model cannot see when the work was physically done, so a job sheet sent between the cancellation and "
    "the lead's stand-down is trusted as the crew lead's signed record. With no cancellation a stand-down goes only to a lead a "
    "reassignment replaced, never to the lead on the work."))
_bk6 = "R3-DP-AC06-breakdown-after-site-disruption"
dneg("N-R6-SWEEP-DP26-swap-during-active-emergency", _bk6, dk(_bk6, "DP26"), {"insert": DCALL("d3")}, "GUARD")
dneg("N-R6-SWEEP-DP26-swap-to-the-same-vehicle", _bk6, dk(_bk6, "DP26"), {"params": {"vehicleId": "v-10"}}, "GUARD")
dneg("N-R6-SWEEP-DP08-stand-down-current-lead-without-cancellation", _bk6, dk(_bk6, "DP26"), {"event": DSTAND("t2")}, "GUARD")
kl_set(DPX, "KL-DP-REFUSAL", (
    "A field technician's refusal of an unsafe assignment (DP20) is open to any technician in every status but CLOSED. It stops "
    "dispatch (DP06), read-back (DP07), reassignment (DP12) and vehicle swap (DP26) for everyone until a supervisor reviews it "
    "(DP21, signed and bound to the refusal number), and the refusing technician is never scheduled, dispatched, reassigned, "
    "issued supplies or allowed to report work on this work order. A scheduled crew lead who refused may be replaced by "
    "rescheduling (DP05). A work order with a standing refusal closes only HELD or CANCELLED."))

# ===================================================================== computational mechanism (LC-D53c / EG-008) and breadth (LC-D68f)
MECH = {
 "43-4051.00": {"CS01": "M04", "CS02": "M02", "CS03": "M07", "CS04": "M01", "CS05": "M10", "CS06": "M01", "CS07": "M01", "CS08": "M04",
                "CS09": "M02", "CS10": "M08", "CS11": "M02", "CS12": "M01", "CS13": "M12", "CS14": "M01", "CS15": "M12", "CS16": "M12",
                "CS17": "M01", "CS18": "M04", "CS19": "M10", "CS20": "M12", "CS21": "M04", "CS22": "M12", "CS23": "M12", "CS24": "M01",
                "CS25": "M01", "CS26": "M10", "CS27": "M06", "CS28": "M02", "CS29": "M01", "CS30": "M04", "CS31": "M12", "CS32": "M04",
                "CS33": "M01"},
 "43-5032.00": {"DP01": "M04", "DP02": "M01", "DP03": "M10", "DP04": "M03", "DP05": "M03", "DP06": "M03", "DP07": "M04", "DP08": "M04",
                "DP09": "M06", "DP10": "M04", "DP11": "M06", "DP12": "M03", "DP13": "M02", "DP14": "M12", "DP15": "M01", "DP16": "M01",
                "DP17": "M12", "DP18": "M01", "DP19": "M02", "DP20": "M12", "DP21": "M12", "DP22": "M04", "DP23": "M12", "DP24": "M04",
                "DP25": "M01", "DP26": "M03"},
}
BREADTH = {
 "43-4051.00": {"decision": "LC-D68f", "onetCode": "43-4051.00", "reversedIn": "CG-REVERSAL-20261209-A009-r1",
                "whyNow": "MD-R01 / HVAC-R02 pilot front desk: the depth record answers every reason of the A009 reversal (verified access, "
                          "split and bounded money with provider results, verified effect and notice before close, referral tracked to a "
                          "decision), so the breadth entry is admitted with it in the same ledger."},
 "43-5032.00": {"decision": "LC-D68f", "onetCode": "43-5032.00", "reversedIn": None,
                "whyNow": "MD-R03 / HVAC-R02 pilot dispatch desk never had a breadth entry; it is admitted with its depth record in the same ledger."},
}

SPECS = [CSX] + ([globals()["DPX"]] if "DPX" in globals() else [])
POST_CLOSE = {}


PROBE_EXPECT = {  # r6: the sonnet delta probes carry no expect; the expectation each probe tests (review text and r6 rulings)
 "jobsheet-after-late-cancel, replaced lead stood down (r5)": "ACCEPT", "same, completed": "ACCEPT",
 "stand-down then other relay then cancel": "ACCEPT", "r5 same lead new vehicle keeps issued parts": "ACCEPT",
 "r5 other lead: disclosure of parts left with replaced lead": "ACCEPT", "cancel: both leads stood down, current first": "ACCEPT",
 "replaced lead not on channel list": "REJECT", "stand-down to the SAME crew after a vehicle swap, no cancellation": "REJECT",
 "r5 consent withdrawal only, RESOLVED": "REJECT", "coverage untold RESOLVED": "REJECT", "coverage told RESOLVED": "ACCEPT"}


def slugid(x):
    import re
    return re.sub(r"[^A-Za-z0-9]+", "-", x).strip("-")


def same_lead_swap(fx):
    """r6: a DP12 that keeps the scheduled lead is the vehicle swap DP26 (same vehicle param, message about kept)."""
    import json
    fx = json.loads(json.dumps(fx))
    lead = None
    for e in fx.get("events") or []:
        p = e.get("params") or {}
        if e.get("op") == "DP05":
            lead = p.get("crewId")
        elif e.get("op") == "DP12":
            if p.get("crewId") == lead:
                e["op"] = "DP26"; e["params"] = {"vehicleId": p.get("vehicleId")}
            else:
                lead = p.get("crewId")
    return fx


DECLARED = {"SN-DP-truck-and-six-planned-any-vehicle-scheduled": "KL-DP-CORE"}


def reviewer_controls(rec, folder):
    """r5: every LC-D36 review round 1 control of this record (opus and sonnet, CONTROLS-D301-r4-*.json copied into
    <payload dir>/reviewer-controls) is added verbatim: REJECT controls as negatives N-R5-<id> (rejected where the engine
    rejects them, the op's run counter forbidden), ACCEPT controls as positives R5-<id> (their final status checked). A REJECT
    control the record accepts, or an ACCEPT control it refuses, stops the build."""
    import glob, json
    from scenario_run import execute
    out = []
    sc0 = next(s for s in rec["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT")
    sets = [(f, "R5") for f in sorted(glob.glob(os.path.join(folder, "CONTROLS-D301-r4-*.json")))]
    sets += [(os.path.join(folder, "CONTROLS-D301-r5-opus-delta.json"), "R6"), (os.path.join(folder, "PROBES-D301-r5-sonnet-delta.json"), "R6")]
    for f, tag in sets:
        for c in json.load(open(f)):
            if c["code"] != rec["occupationId"]:
                continue
            c = dict(c, expect=c.get("expect") or PROBE_EXPECT[c["id"]], id=slugid(c["id"]))
            fx = same_lead_swap(c["fixture"])
            actors = dict(sc0.get("actors") or {}); actors.update(fx.get("actors") or {})
            sc = {"actors": actors, "initialState": json.loads(json.dumps(fx.get("initialState") or {})), "events": json.loads(json.dumps(fx["events"]))}
            x = execute(rec, sc)
            if c["expect"] == "REJECT" and c["id"] in DECLARED:
                # declared, not enforced (reviewer remedy "or declare it"): kept as a positive naming its KL
                assert x["rejectedAt"] is None and DECLARED[c["id"]] in json.dumps(rec["depth"]["knownLimitations"]), c["id"]
                st = x["state"]["case"]["status"]
                out.append(dict(sc, id=f"R5-{DECLARED[c['id']]}-declared-{c['id']}", expectedFinalState={"case.status": st},
                                checkpoints=[{"afterEvent": len(sc["events"]) - 1, "expect": {"case.status": st}}]))
            elif c["expect"] == "REJECT":
                assert x["rejectedAt"] is not None, ("reviewer control accepted", c["id"])
                k = x["rejectedAt"]; op = sc["events"][k]["op"]
                n = 1 + sum(1 for e in sc["events"][:k] if e["op"] == op)
                out.append(dict(sc, id=f"N-{tag}-" + c["id"], expect="REJECT", rejectAt=k, rejectClass=x["rejectClass"],
                                forbiddenEffects=[{"path": f"runs.{op}", "value": n}]))
            else:
                assert x["rejectedAt"] is None, ("reviewer liveness control refused", c["id"], x["why"])
                st = x["state"]["case"]["status"]
                out.append(dict(sc, id=f"{tag}-" + c["id"], expectedFinalState={"case.status": st},
                                checkpoints=[{"afterEvent": len(sc["events"]) - 1, "expect": {"case.status": st}}]))
    return out


def write(D, out, ts):
    import hashlib, json, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        for o in r["depth"]["operations"]:
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
            o["mechanism"] = "MECH:" + MECH[s["code"]][o["id"]]
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        r["depth"]["breadthAdmission"] = BREADTH[s["code"]]
        r["depth"]["scenarios"] += reviewer_controls(r, os.path.join(os.path.dirname(os.path.abspath(out)), "reviewer-controls"))
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D68a (decisions/CL-OWNER-DECISION-20261222-D68-r1.json, scope/CL-DEPTH-REOPEN-D68-r1.json batch D301) lifting "
                            "LC-D52d for this batch; LC-D68f breadth admission with the depth record; LC-D14, LC-D15, LC-D16; LC-D31c core first "
                            "version; LC-D36 two-key program; LC-D53c mechanisms; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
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
    assert so != out
    t = json.dumps(sx, indent=1, ensure_ascii=False) + "\n"
    open(so, "w").write(t)
    return so, hashlib.sha256(s.encode()).hexdigest(), hashlib.sha256(t.encode()).hexdigest()


if __name__ == "__main__":
    D, OUT = sys.argv[1], sys.argv[2]
    assert os.path.basename(OUT) == BATCH + ".json", (OUT, BATCH)
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D13/D14 gate)
    so, h1, h2 = write(D, OUT, ts)
    print("payload", OUT, h1)
    print("srcx   ", so, h2)
    print("timestampUtc", ts, {s["code"]: len(s["ops"]) for s in SPECS},
          {s["code"]: sum(1 for x in s["negatives"]) for s in SPECS})
