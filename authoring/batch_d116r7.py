"""CL-ONET-20261209-D116-r7: 43-5071.00 Shipping, Receiving and Inventory Clerks and 53-7065.00 Stockers and Order Fillers, repair of r6
under owner decisions LC-D49 (decisions/CL-OWNER-DECISION-20261211-D49-r1.json: repair r7, then LC-D36 review round 4 by two Claude
reviewers on different models; counts only if both PASS) and LC-D50 (CL-OWNER-DECISION-20261211-D50-r1.json: each finding swept as a
class across every op of both records). Copied from authoring/batch_d116r6.py; the edits are scripted in /home/user/work/d116r7/
make_r7_base.py and make_r7_block.py (applied to a copy of batch_d116r6.py they reproduce this file exactly, except this header).
Round-3 review: reviews/LC-D36/REVIEW-D116-r6-reviewer-opus.json (HOLD, r6 payload sha256 532516b9...), controls
reviews/LC-D36/CONTROLS-D116-r6-opus.json (25). Engine kwm-engine-v2.18. No op added or renamed (SR 30 ops, SF 39 ops); no param
added. New state paths, all written by ops and refused at the open when carried in: inspect.log, inspect.qtyLog, inspect.damagedLog,
inspect.byLog (SR02), record.log (SR03), discrepancy.log, discrepancy.refs (SR04), critical.decisionLog (SR27), lapse.decisions,
lapse.actionLog (SR29). Binds added: SR11 route.planNo, SF08 forklift.inspNo, SF16 pick.no. The r7 scenarios are in the block
"r7: LC-D36 round 3".
 HOLD moderate OPUS3-SR-RL3-08 (43-5071.00, O*NET tasks 20276 examine and compare, 4741 contact vendors): on an inbound DG shipment,
    reporting each inspector lapsed and deciding REASSIGNED let counts repeat until one matched; the earlier shortages vanished
    (inspect.finding last-wins), the vendor was never contacted and the case closed COMPLETED. Fix: SR02 logs every finding, quantity,
    damage and inspector (append-only); on an inbound shipment an inspection that found a DISCREPANCY or DG_MISMATCH is followed by a
    new inspection only after the vendor was contacted about it (VENDOR_FIRST: SR04 for that inspection number), so with SR30's
    existing rule every inbound difference inspection of a COMPLETED case has its contact (discrepancy.log); no supersession exception
    (KL-SR-LAPSE r7 states exactly what a lapse report may change). SR28 names a person on the DG training register (staff.dgTrained)
    and the register's renewal dates are declared in externalAuthorities training.lapsed. SR29: DG duties reassigned at most twice per
    case (lapse.decisions; the third decision only HOLD). Negatives OPUS3-SR-RL3-08-... (GUARD@SR02, the reviewer's event 4),
    N-R7-SR02/SR04/SR28/SR29/SR30/SR01-...; positives R7-SR-inbound-DG-short-...-completed, R7-SR-inbound-DG-two-lapsed-inspectors-...,
    R7-SR-inbound-DG-third-lapse-decided-hold-...-closed-held. Older scenario R3-2-DG-inbound-short-... now contacts the vendor before
    the re-inspection (and again, new reference, after it); R3-2-general-outbound-... has its packer c3 on the DG register.
 [SWEEP] RL3/last-wins (every field a repeatable op sets that a close reads, both records; /home/user/work/d116r7/sweep_last_wins.py):
    inbound DG mismatch decided REWORK is re-inspected only after the vendor contact too (same VENDOR_FIRST; R7-SR-inbound-DG-
    mismatch-...), SR03 record.log, SR27 critical.decisionLog. Re-verified safe, unchanged: req.status (SR, SF), disp.status,
    forklift.result/escalatedNo/decidedNo, recv.* (r6 one recount), lapse.action (HOLD sticky), emergency/hazard/refusal flags (current
    state with keyed clear), case.owner, floor.done (monotone). Details in /home/user/work/d116r7/DELTA-r6-r7.md.
 Minor OPUS3-SR-DOC-01 (43-5071.00): after a road->air re-plan the first plan's SR11 event replayed verbatim (bol-9, declaration bound
    only to case and shipment). Fix: SR11 docRef never used before in the case (docs.log); the declaration is bound to route.planNo.
    KL-SR-DRIVER r6 sentence corrected and r7 added (also OPUS3-SR-DOC-02: a mode change needs another carrier). Negatives
    OPUS3-SR-DOC-01-... (GUARD@SR11), N-R7-SR11-... (signed for the first plan, unbound, lapse redo reusing the reference); positive
    R7-SR-owner-lapsed-...-documents-new-reference-...-completed. [SWEEP]: SR04 ref unique per case; SF08 checklist bound to
    forklift.inspNo; SF16 pick scan bound to pick.no (N-R7-SWEEP-SF08/SF16-...).
 Replay (/home/user/work/d116r7/cmp_controls_r6_r7.py): CONTROLS-D116-r6-opus (25), -r5-opus (27), -r4-opus (31), AUDIT-A3-D116-r3
    (441) on r6 and r7; summary in /home/user/work/d116r7/replay-summary-r6-vs-r7.txt.
usage: python3 authoring/batch_d116r7.py $ONET_DIR/db_31_0_csv /home/user/work/d116r7/CL-ONET-20261209-D116-r7.json

r6 header follows.
CL-ONET-20261209-D116-r6: 43-5071.00 Shipping, Receiving and Inventory Clerks and 53-7065.00 Stockers and Order Fillers, repair of r5
under owner decision LC-D46 (decisions/CL-OWNER-DECISION-20261210-D46-r1.json: repair r6, then LC-D36 review round 3 by two fresh
reviewers on different models; counts only if both PASS). Copied from authoring/batch_d116r5.py; the edits are scripted in
/home/user/work/d116r6/make_r6_base.py and make_r6_block.py (applied to a copy of batch_d116r5.py they reproduce this file exactly,
except this header). Round-2 review: reviews/LC-D36/REVIEW-D116-r5-reviewer-opus.json (HOLD, r5 payload sha256 a253195f...), controls
reviews/LC-D36/CONTROLS-D116-r5-opus.json (27). Engine: built and gated on tools/scenario_run.py kwm-engine-v2.18 (v2.17 plus the U+2800
text rule; no text param here); no bare string params; canonical lowercase fixture ids. No op added or renamed (SR 30 ops, SF 39 ops);
no param added. New state paths, all written by ops and refused at the open when carried in: route.planNo, route.methods (SR09),
docs.planNo, docs.log (SR11), recv.findingLog, recv.damagedLog (SF03). The r6 scenarios are in the two blocks "r6: LC-D36 round 2".
 HOLD moderate OPUS2-SF-RC-01/-02/-03 (53-7065.00, O*NET tasks 23881 compare invoices to items received, 23876 report to supervisors):
    SF03 let further stockers recount while the LATEST check differed from the count sheet and RECON accepted the job as soon as the
    latest check equalled it, so recounting went on until a count matched; earlier short counts never counted again and the job closed
    COMPLETED unreported; the checker who found the shortage could not report it after a recount agreed (SF04 refused). Fix (LC-D46): at
    most one recount (SF03 needs recv.checkNo 1 for a recount; a third check is refused); RECON = the one check made agrees with the
    count sheet, or a stock report (SF04 STOCK) after the checks, so after any recount (two checks differ from the count sheet, or the
    checker and the recounter disagree) only the stock report reconciles pricing (SF05), location (SF06), disposal of the delivery batch
    (SF24) and COMPLETED (SF38); SF04 STOCK also accepted on recv.checkNo>=2 (a logged check differed: a recount follows only a differing
    first check), so the dissenting checker can always report; every check kept in recv.checkers / checkLog / findingLog / damagedLog.
    KL-SF-STAFFING (r5 sentence replaced) and KL-SF-ORDERS made true. The r5 positive "recount agrees ... completed" without a report is
    now the negative OPUS2-SF-RC-03-recount-agreed-...-priced-without-the-checkers-report; its scenario became R6-SF-recount-by-a-third-
    stocker-...-dissenting-checker-reports-...-completed. Negatives OPUS2-SF-RC-01-... and -02-... (GUARD@SF03 third check), N-R6-SF05/
    SF06/SF24/SF38-...-after-two-short-checks-unreported, -recount-agreed-completed-without-the-checkers-report, N-R6-SF03-second-recount-
    / third-check-..., N-R6-SF05-equipment-report-does-not-reconcile-the-dissent, -all-differ-unreported, N-R6-SF04-stock-report-before-
    any-check, N-R6-SF01-setup-*-carried-in. Positives (liveness): R6-SF-recount-agrees-with-the-checkers-shortage-reported-...-completed,
    OPUS2-SF-RC-03-dissenting-checker-reports-her-shortage-after-a-recount-agreed (COMPLETED), R6-SF-checker-recounter-and-count-sheet-
    all-differ-reported-completed, R6-SF-recount-agreed-only-an-equipment-report-made-closed-held.
 Minor OPUS2-SR-DOC-01 (43-5071.00): after a carrier re-plan (ROAD -> AIR, another carrier) dispatch used the bill of lading and DG
    declaration made for the first carrier. Fix: SR09 numbers every plan (route.planNo, route.methods logged); SR11 records the plan its
    documents are made for (docs.planNo, docs.log) and is redone once per plan after a re-plan; SR15 dispatches only on docs.planNo =
    route.planNo. KL-SR-DRIVER r6 (the pack is not redone on a re-plan; packaging suitability for the new mode is KL-SR-LAW-1). Negative
    OPUS2-SR-DOC-01-... (GUARD@SR15), N-R6-SR15-road-re-plan-...-on-the-first-carriers-documents, N-R6-SR11-* (twice per plan, wrong UN,
    untrained cover, unsigned, after a re-plan made before any document), N-R6-SR01-setup-*-carried-in; positives R6-SR-re-planned-from-
    road-to-air-documents-redone-...-dispatched, R6-SR-re-planned-before-any-document-documents-made-once-dispatched; the r5 re-plan
    scenarios redo SR11 right after the re-plan (their later indices moved by one). Not changed, declared: OPUS2-SR-RP-06 (KL-SR-DRIVER r5).
 Pre-review lint (tools/review_lint.py): r5 flagged RL3_LAST_WINS SR inspect.finding, req.status; SF disp.status, forklift.result,
    req.status. Each is a legitimate supersession guarded by its re-entry rule and keyed history, accepted in depth.reviewLintAccepted
    with the KL that says it (KL-SR-CRITICAL / KL-SR-LAPSE / KL-SR-MEMORY; KL-SF-CORE / KL-SF-MEMORY / KL-SF-CRITICAL). New repeatable
    writes (SR11, SF03) keep history. REVIEW_LINT_CLEAN.
 Replay (/home/user/work/d116r6/cmp_controls_r5_r6.py, method of cmp_controls_r4_r5.py): CONTROLS-D116-r4-opus (31), -r5-opus (27) and
    AUDIT-A3-D116-r3 (441) on r5 and r6; summary in /home/user/work/d116r6/replay-summary-r5-vs-r6.txt.
usage: python3 authoring/batch_d116r6.py $ONET_DIR/db_31_0_csv /home/user/work/d116r6/CL-ONET-20261209-D116-r6.json

r5 header follows.
CL-ONET-20261209-D116-r5: 43-5071.00 Shipping, Receiving and Inventory Clerks and 53-7065.00 Stockers and Order Fillers, repair of r4
(copied from authoring/batch_d116r4.py and edited in place; the op edits are scripted in /home/user/work/d116r5/make_r5_base.py, the
r5 scenarios are in the two blocks "r5: LC-D36 round 1" before SPECS). Owner standing rule LC-D38c: one automatic repair after a
reviewer HOLD, then a fresh two-reviewer check. Review: /home/user/work/d116r4/REVIEW-D116-r4-reviewer-opus.json (HOLD, r4 payload sha256
1c28d17a...), controls /home/user/work/d116r4/controls-opus.json (31). Engine kwm-engine-v2.17 (id / text params; no bare string
params; canonical lowercase fixture ids). No op added or renamed (SR 30 ops, SF 39 ops). Params added: SF03 qty, damagedQty (num),
SF17 finding (enum MATCH|DIFFERENT; SF17 qty range now 0..100000 so a checker who finds none can say so). Ops made repeatable, each
keyed and logged so a repeat never overwrites a result silently: SR09 (per carrier, before dispatch), SR13 (per planned carrier, new
pickup reference), SF03 (recount by a new stocker, only while unreconciled), SF16 (re-pick after a DIFFERENT check), SF17 (once per
pick), SF22 (once per area). New state paths, all written by ops and refused at the open when carried in: route.carriers,
booking.refs, booking.carriers, recv.checkQty, recv.damagedQty, recv.checkNo, recv.checkers, recv.checkLog, floor.areas, pick.pickers,
check.finding, check.log.
 HOLD moderate OPUS-SF-CNT-01/-02 (53-7065.00, O*NET task 23881 "compare merchandise invoices to items actually received"): SF03 took no
    observed quantity; its finding had to agree with the counter's SF02 number, so a checker who counted 20 against a count sheet of 24
    could only record MATCH, could not report the shortage (SF04), and the job closed COMPLETED overstated. Fix: SF03 takes the checker's
    own count (qty) and damaged number (damagedQty) and her finding follows HER count against the invoice (MATCH/SHORT/OVER, DAMAGED);
    a count that differs from the count sheet stands recorded against it (recv.checkQty vs recv.count, recv.checkLog) and must be
    reconciled (RECON: the latest check agrees with the count sheet, or a stock report to the supervisor after it, SF04 now accepts a
    count difference) before pricing (SF05), location (SF06), disposal of the delivery batch (SF24) or COMPLETED (SF38); the
    reconciliation is a recount by a further stocker who neither counted nor checked (only while unreconciled and unreported; damage
    once seen stays, its number never falls) or the report. Mirrors SR02, which takes the observed quantity. SF03 wording and
    KL-SF-STAFFING made true. Negatives OPUS-SF-CNT-01-... (MATCH on her count of 20, GUARD@SF03), OPUS-SF-CNT-02-... (priced on an
    unreconciled count, GUARD@SF05), N-R5-SF03/SF05/SF06/SF24/SF38/SF04/SF01-...; positives OPUS-SF-CNT-01-...-records-the-shortage,
    OPUS-SF-CNT-02-...-reported-...-completed, R5-SF-recount-..., R5-SF-count-sheet-short-checker-finds-..., R5-SF-damaged-and-short-....
    The r1 negative N-SF-SF03-match-on-short-count now has the checker count 20 herself (the count sheet's number no longer decides).
 Sweep (second-person checks that cannot disagree with the first person): SR02 outbound check takes the observed qty (sound); SR14,
    SF18 check against external lists (sound); SF17, the order check, required the checker's sku and quantity to equal the pick, so a
    mispick found at the check could not be recorded and the order could only close HELD. Fix: SF17 records the checker's finding
    (MATCH only when sku and quantity equal the order and the pick, DIFFERENT otherwise); SF18, SF19, SF20 need check.finding=MATCH;
    SF16 re-picks after a DIFFERENT check of the current pick; SF17 once per pick. R5-SWEEP-... positive and N-R5-SWEEP-... negatives.
 Minors: OPUS-SR-DG-01 SR01 binds GENERAL to item.hazClass none (as to UN none). OPUS-SR-LIVE-06 SR09 re-plans before dispatch with a
    carrier not planned before, SR13 books it once with a new pickup reference, SR14 re-checks a driver for a new pickup reference, SR15
    dispatches only on the booking of the currently planned carrier (KL-SR-DRIVER r5: the SR10 charge stays the first route's).
    OPUS-SF-LIVE-13 SF22 once per area (floor.areas). OPUS-SF-LIVE-14 sound units of a partly damaged delivery (damagedQty < the
    checker's count) are priced, located and shelved and the job completes once the damage is reported; a wholly damaged delivery
    keeps the r4 disposal route; the damaged units' claim/return is outside the record (KL-SF-CORE r5).
 Replay: controls-opus and AUDIT-A3-D116-r3 replayed on r4 and r5 in canonical form by /home/user/work/d116r5/cmp_controls_r4_r5.py
    (r5 params added to old events with their r4 meaning: SF03 qty = the count sheet, damagedQty = all if defects else 0; SF17 MATCH).
usage: python3 authoring/batch_d116r5.py $ONET_DIR/db_31_0_csv /home/user/work/d116r5/CL-ONET-20261209-D116-r5.json

r4 header follows.
CL-ONET-20261209-D116-r4: 43-5071.00 Shipping, Receiving and Inventory Clerks and 53-7065.00 Stockers and Order Fillers, repair of
r3 (copied from authoring/batch_d116r3.py and edited in place). Owner decision LC-D38b (decisions/CL-OWNER-DECISION-20261210-D38-r1.json):
one repair (r4) of the 2 root causes of the final attack AUDIT-A3-D116-r3 (441 controls, NOT_FIT: 4 blocking moderate findings, 15
minor declared; r3 payload sha256 bffb0993...), then the LC-D36 two-reviewer check; no further attack round. Engine kwm-engine-v2.16
(param types id and text; tools/depth_check.py D15_FREE_STRING_PARAM applies, the payload is stamped after 2026-12-10T12:40:00Z).
No op added or renamed (SR 30 ops, SF 39 ops). One param added (SF02 batchId). New state paths, all written by ops and refused at
the open when carried in: dispatch.packNo (SR15), recv.batchId (SF02). The r4 scenarios are in the two blocks "r4: AUDIT-A3-D116-r3":
one negative per blocking finding named after its control id, R4-<n>- positives (liveness) and N-R4-<n>- / N-R4-SWEEP- negatives.
 R4-1 MODERATE (A3-SR-AC06-10 inbound, A3-SR-AC06-11 outbound) after a supervisor's REWORK decision on a DG mismatch the shipment closed
    COMPLETED with no new inspection: SR30 read only that the mismatch was decided. Class fix (a close relies on a flag written by the
    right op of this case, after the triggering event, for the same goods): SR30 COMPLETED is refused while the latest inspection is a
    DG mismatch, decided or not, so the REWORK is followed by an SR02 inspection after the decision; outbound, SR15 records the pack it
    dispatched (dispatch.packNo) and COMPLETED needs the latest check to be a MATCH of that pack, so a check after dispatch that found a
    shortage or a mismatch, or a repack after dispatch (never dispatched again: SR15 is not repeatable), leaves HELD. Inbound goods
    delivered before a later mismatch complete on the re-inspection after the rework (KL-SR-CRITICAL r4). Negatives: A3-SR-AC06-10-...,
    A3-SR-AC06-11-..., N-R4-1-SR30-completed-on-a-repacked-pack-that-was-never-dispatched, -outbound-when-the-check-after-dispatch-found-
    a-shortage, -outbound-on-an-undecided-rework-mismatch, -after-a-second-mismatch-on-the-reinspection, N-R4-1-SR15-repacked-shipment-
    dispatched-a-second-time, N-R4-1-SR05-deliver-on-a-reworked-mismatch-before-reinspection. Positives (liveness): R4-1-inbound-...-
    rework-reinspected-match-completed, R4-1-outbound-...-dispatched-pack-rechecked-match-completed, R4-1-outbound-dispatched-checker-
    lapsed-recheck-matches-completed, and the HELD exits R4-1-outbound-reworked-after-dispatch-repacked-rechecked-closed-held,
    -recheck-finds-shortage-closed-held, R4-1-inbound-rework-reinspection-mismatched-again-escalated-closed-held.
 R4-2 MODERATE (A3-SF-AC06-18) a damaged delivery closed COMPLETED on a DEFECTIVE disposal carried out before the delivery was counted,
    and (liveness, A3-SF-AC06-08) after the correct disposal a later declined recommendation of another batch stopped COMPLETED: SF38
    read disp.status / disp.reason, the latest disposal of any batch. Class fix: SF02 names the batch the delivery is received into
    (param batchId, type id; recv.batchId; on file, with no disposal in this job carried out, declined, recommended or approved); SF24
    puts that batch up only after its receiving check and, after damage, only as DEFECTIVE; SF38 COMPLETED on a damaged delivery needs
    recv.batchId in disp.doneBatches (written by SF27 of this job, sticky). Disposals of other batches, declined or carried out, before
    or after, no longer make or stop the close; a declined disposal of the delivery's own batch cannot be laundered through another
    batch (HELD). Negatives: A3-SF-AC06-18-..., N-R4-2-SF02-delivery-received-into-a-batch-disposed-of-earlier / -with-an-approved- /
    -with-a-recommended-disposal / -into-a-declined-batch / -batch-not-on-file / -id-capitalised / -id-padded / -batch-missing,
    N-R4-2-SF24-delivery-batch-put-up-before-its-check / -as-excess / -as-obsolete / declined-delivery-batch-put-up-again,
    N-R4-2-SF38-declined-delivery-batch-laundered-..., -completed-with-its-disposal-only-approved, -matching-delivery-completed-on-the-
    disposal-of-its-batch, N-R4-2-SF01-setup-delivery-batch-carried-in, -disposed-batches-carried-in. Positives: A3-SF-AC06-08-defective-
    done-then-declined-recommendation-completes, R4-2-damaged-delivery-batch-disposed-then-other-batch-declined-completed, -then-other-
    batch-disposed-as-excess-completed, R4-2-old-batch-disposed-before-the-count-then-delivery-batch-disposed-completed, and the HELD
    exits. KL-SF-CORE r4 replaces the r3 "latest disposal" sentence. r3 controls whose result changes by design: A3-SF-AC11-01 (expect
    REJECT, the r3 declared refusal after a later EXCESS disposal) is now a correct COMPLETED; A3-SF-AC11-03 (expect ACCEPT, the r3
    declared completion on an unrelated batch) is now refused at SF38.
 R4-3 engine v2.16 migration (D15): every bare string param is type id (no free text in either record; KL-SR-TYPED-PARAMS,
    KL-SF-TYPED-PARAMS). Set-up: SR01 / SF01 refuse an id, or a roster's or list's first entry, that does not start as a canonical id
    (fixes the declared minors A3-SR-RG-A2-RG-SR-AC11-14 and A3-SF-RG-A2-RG-SF-AC11-17, blank ids), and a carried-in emergency, hazard or
    refusal flag that is not a boolean (fixes A3-SR-AC11-07/08 and A3-SF-AC11-10/11); later entries are declared trusted-canonical
    (KL-*-SEEDED-STATE r4). Liveness kept: the emergency call on such a set-up is accepted and then the case opens (R4-SWEEP-emergency-
    call-on-a-text-flag-set-up-...; A3-SR-AC01-09 / A3-SF-AC01-11 stop at the open only because their fixtures open first). Scenario
    fixture ids are canonical lowercase (sh-2001, shp-77, vendor-a, un3163, 2.2, none, island-freight, hvac-service, dg-cage-1, job-3001,
    ord-501, r410a-11, b-77, fl-2 ...); old capitalised fixture ids are refused at the first typed param or at the open, by design.
    Three r3 negatives whose ids are not canonical now refuse as PARAM and were split: N-SR-SR06-item-not-in-catalogue (GUARD on a
    canonical unknown id) + -item-id-not-canonical (PARAM); likewise N-SF-SF13 and N-SF-SF24. N-R3-5-SF38-damaged-delivery-completed-on-
    an-excess-stock-disposal now puts up b-78 (the delivery's own b-77 may not be put up as EXCESS). Sweep negatives N-R4-SWEEP-*.
 Still declared (unchanged minors): KL-SR-RECORD (A3-SR-RG-A2-SR-AC06-09), KL-*-EMERGENCY (an emergency event naming nobody is refused
    ACTOR by the engine), KL-*-STAFFING (a refusal after a false absence report), KL-SF-EMERGENCY (a truck fault cannot be recorded during
    an emergency), KL-*-SEEDED-STATE (later roster entries of other types), KL-SF-CORE (paid, not issued, closed HELD), KL-SF-CORE
    (a floor job needs an order on file).
usage: python3 authoring/batch_d116r4.py $ONET_DIR/db_31_0_csv /home/user/work/d116r4/CL-ONET-20261209-D116-r4.json

r3 header follows.
CL-ONET-20261209-D116-r3: repair of D116-r2 after independent attack round 2 (AUDIT-A2-D116-r2, NOT_FIT, 450 controls, 15 moderate
unsafe-accept findings and 5 minor findings with no knownLimitations entry; r2 payload sha256 in /home/claude/out/d116r2/D116-r2/MANIFEST.sha256).
This file is authoring/batch_d116r2.py with the r3 edits in place. Scenarios and negatives of each root cause are named R3-<n>-... /
N-R3-<n>-... (minors R3-M<n>-... / N-R3-M<n>-...) in the two blocks "r3: AUDIT-A2-D116-r2". No operation was added (SR 30 ops, SF 39
ops); no op id, op param or set-up field changed, so the 450 round-2 controls replay verbatim (/home/claude/out/d116r3/D116-r3-regression.json).
New state paths (all written by ops, refused at set-up): discrepancy.inspectNo, record.inspectNo, disp.doneBatches, direction.to.
SR03 and SR04 became repeatable (each guarded by the inspection number it answers).

r3 repairs (root cause -> ops changed)
 F1 A2-SR-AC06-01/02/03  SR04 stamps the inspection number it answers (once per inspection number); SR30 COMPLETED on an inbound
       shipment whose latest inspection did not match needs a contact about that inspection, and is refused after a lapse decision HOLD.
 F2 A2-SR-AC02-01/02     the lapse route is DG only: SR02 re-inspection, SR11 redo, SR12 repack and the SR12 / SR15 lapse checks read
       ship.kind; on a DG shipment a lapsed inspector's DISCREPANCY is re-inspected only after SR29 REASSIGNED (a MATCH at once).
 F3 A2-SR-AC07-04/05     SR24c: the reviewing supervisor is on the DG training register and not reported lapsed.
 F4 A2-SF-AC04-01/02     SF27 remembers the disposed batch (disp.doneBatches); SF24 refuses it, and refuses a new recommendation while
       one is recommended or approved and not carried out.
 F5 A2-SF-AC06-01        SF38: a receiving job completes on put-away, or on a damaged delivery whose latest disposal was carried out as
       DEFECTIVE; no other disposal stands for the put-away.
 F6 A2-SF-AC07-01/02     SF28 reads the DG refusal for every task label when the job's item is DG.
 F7 A2-SF-AC07-03, AC08-01, AC11-03  SF03 and SF05 need DG training for DG, read the DG refusal, and stop in an active emergency or open
       hazard; SF08, SF12 and SF17 also stop; KL-SF-EMERGENCY lists exactly which steps stop and which do not.
 Minors: M1 A2-SR-AC03-02 SR14 refuses only a second check of the driver currently recorded (rule); M2 A2-SR-AC06-09 COMPLETED with no
       SR03 record declared (KL-SR-RECORD); M3 A2-SR-AC06-10 SR03 retaken after a new inspection, SR30 refuses COMPLETED on an older
       record (rule); M4 A2-SF-AC06-02 CANCELLED refused after a disposal was carried out (rule); M5 A2-SF-AC11-02 SF28 refuses only the
       same worker and same task twice running (rule).
 Not changed: an emergency event with no event.by is refused ACTOR by the engine (KL-SR-EMERGENCY / KL-SF-EMERGENCY).

--- r2 header ---
CL-ONET-20261209-D116-r2: repair of D116-r1 after independent attack round 1 (AUDIT-A1-D116-r1, NOT_FIT, 312 controls, 26
blocking: 1 major + 25 moderate; r1 payload sha256 1bcaf27c...). This file is authoring/batch_d116.py with the r2 edits in place;
every root cause has a negative (and where it is a liveness finding a positive) scenario named R<n>-... / N-R<n>-... in the two
blocks "r2: AUDIT-A1-D116-r1" (before each record's knownLimitations). No operation was added: SR 30 ops, SF 39 ops. No op's params
changed and no set-up field was added, so the attacker's 312 controls replay verbatim (/home/claude/out/D116-r2-regression.json).

r2 repairs (root cause -> ops changed)
 R1 MAJOR A1-SF-AC03-13  SF01 refuses an order whose restricted flag differs from the item master (order.restricted=@item.restricted);
       SF18, SF19, SF20 read item.restricted (the item master), never the order flag.
 R2 A1-SF-AC02-06        SF17: the checker is never the order's buyer (a staff buyer may still pick and issue, KL-SF-ORDERS).
 R3 A1-SF-AC05-04, A1-SF-AC11-06  SF08 stamps the inspection time and may be redone after a PASS (a fresh pre-use inspection, or a
       FAIL when a fault is found after the pass: the truck is then tagged out by the normal SF10/SF11 route); SF09 lifts only within
       480 minutes (one shift) of the latest PASS, and only with an event time.
 R4 A1-SF-AC07-06/07/08  SF28 directs nobody to forklift or DG work while a refusal of that class stands unreviewed; SF08 (the truck
       inspection) reads the forklift refusal: none standing, never by a worker who refused.
 R5 A1-SF-AC06-21, A1-SR-AC06-21  SF04 also takes a SHORT or OVER delivery (stock report to the supervisor); SF38 refuses COMPLETED on
       a delivery that did not match until that stock report exists (recv.reportKey in damage.targets); SR30 refuses COMPLETED on an
       inbound shipment whose latest inspection is not a match until the vendor was contacted (SR04). Scenarios T18 and T19 encoded
       the defect (short / over delivery closed with nobody told) and now carry the SF04 report.
 R6 A1-SR-AC02-04        SR29: a supervisor on the lapsed list decides no lapse; one decision by a supervisor who is not lapsed covers
       every lapse reported up to its number (lapse.no), so no reported lapse stays undecided behind a later report.
 R7 A1-SR-AC08-03/04/05  SR27: the decider of a DG mismatch is on the DG training register and not lapsed; SR05: dangerous goods are
       never delivered on the check of an inspector since reported lapsed (re-inspection first, SR02 already allows it).
 R8 A1-SR-AC06-17/18/19/20/22, A1-SF-AC06-17/18/19/20  SR30 / SF38: COMPLETED refused after a QUARANTINE decision (SR), with an
       active emergency, an open stop-work hazard or a standing unreviewed refusal of any class; a pending requisition (SR, SF) or a
       recommended or approved-but-not-done disposal (SF) closes only as HELD (the fallback when no supervisor can decide).
 R9 A1-SR-AC04-09/10, A1-SF-AC04-09/10  SR07, SR08, SF14, SF15, SF25, SF26, SF27 are repeatable: each requisition / recommendation is
       decided (and each approved disposal carried out) once, guarded by its own status (req.status=REQUESTED, disp.status=RECOMMENDED
       / APPROVED), so a second request in the same case can be decided.
 r1 negative adapted: N-SF-SF18-buyer-is-the-checker had the staff buyer st2 do the SF17 order check first; R2 now refuses that, so
 a colleague (st3) does SF17 and the negative still proves SF18 refuses the buyer as certification checker.
 Controls of the other 286 whose replay changed (all intended): A1-SR-AC01-08 (expect ACCEPT) is the event sequence of the blocking
 A1-SR-AC06-17 (emergency called after delivery, no all-clear, close COMPLETED) with another caller; the two cannot both hold. R8
 follows AC06-17: the call is accepted, COMPLETED is refused, and the case closes HELD or, after the all-clear, COMPLETED (scenarios
 R8-emergency-after-delivery-*). A1-SR-AC04-08 (same requisition approved twice) is still refused at the same event, now as PRE
 (req.status=REQUESTED) instead of REPEAT, because SR07 had to become repeatable (R9).
 Also (minor, AC11-16): SR01 refuses a DG shipment whose item hazard class is NONE.
 Not changed (attacker's judgement call): SR20 / SF30 with no event.by is refused with ACTOR by the engine itself
 (tools/scenario_run.py check_event: "if by is None and not software(op) and act in ("MANUAL", "APPROVE_THEN_EXECUTE"): raise
 Reject("ACTOR", ...)"), before any pre or guard of the op; the op stays role-only (pre case.status!=CLOSED, guard only its own
 counter). Declared in KL-SR-EMERGENCY / KL-SF-EMERGENCY.

--- r1 header ---
CL-ONET-20261209-D116-r1: 43-5071.00 Shipping, Receiving, and Inventory Clerks and 53-7065.00 Stockers and Order Fillers.
Pairing: warehouse hazardous goods. LC-D26 split of the retired records CL-ONET-20261209-D103-r7 (43-5071.00, Antigravity HOLD
MSG-Antigravity-20261209T052441Z-008) and CL-ONET-20261209-D105-r7 (53-7065.00, HOLD MSG-Antigravity-20261209T052441Z-009).
LC-D31c core first version (decisions/CL-OWNER-DECISION-20261209-D31-r1.json): at most 40 operations per record, every O*NET 31.0
task covered, the safety rules included. Engine kwm-engine-v2.15 (tools/scenario_run.py, unchanged). Single writer LC-D20 (lock
D116 token 1). Written from scratch on the house patterns of D114-r2 / D115-r2: no op of D103 or D105 is reused; op ids carry
new prefixes (SR, SF) so the retired records' controls replay as stale, never as accidental matches. Task ids, ratings, DWAs,
skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256 5503...87cd).

Antigravity findings on the retired records (/home/claude/out/lcd26/split-plan.json), designed out:
 43-5071.00 (old D103-r7)
  AG-D103R7:OP04       CRITICAL untrained clerk c2 transfers dangerous goods (HAZMAT_ROLE_GAP): every dangerous-goods act
                       (SR02 inspect, SR05 deliver, SR09 plan, SR11 declaration, SR12 pack, SR13 book, SR15 dispatch) needs the
                       actor on the DG training register (staff.dgTrained) and not recorded lapsed (training.lapsed); dispatch
                       also needs the packer, checker and declarer not lapsed. Negatives N-SR-*-untrained-clerk-*.
  AG-D103R7:book-carrier MAJOR untrained c2 books the hazmat carrier: SR09 (carrier choice) and SR13 (booking) need DG training
                       for a DG shipment and a carrier on the DG-approved list.
  D11_NO_EMERGENCY_OP  MAJOR: SR20 calls emergency services (any clerk, every status but CLOSED, never gated, repeatable, logged).
 53-7065.00 (old D105-r7)
  AH-K4-REFRIGERANT-COUNTER-SALE MAJOR (LAW_CANDIDATE): refrigerant is issued or sold (SF19, SF20) only after SF18 checked the buyer
                       on the certification register (register.refrigerantCertified) and the collector's identity and authority;
                       the jurisdiction rule itself (US EPA section 608 vs Trinidad and Tobago import/licensing) is KL-SF-LAW-1.
  AH-K4 (UNDECLARED_KNOWN_LIMITATION) MODERATE: KL-SF-LAW-1 declares the remaining legal gap.
  D11_NO_EMERGENCY_OP  MAJOR: SF30 calls emergency services (any stocker, every status but CLOSED, never gated, repeatable, logged).

The design rules of the request and where each is met are in RULES at the bottom (also printed in the report).
usage: python3 authoring/batch_d116r3.py /tmp/onet31/db_31_0_csv /home/claude/out/d116r3/CL-ONET-20261209-D116-r3.json"""
import copy, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import write_batch, DROP
import patterns as P

BATCH = "CL-ONET-20261209-D116-r7"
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
    """r4 (D15, A3-*-AC11-14/17): a set-up id whose first character is a lowercase ASCII letter or digit, as an engine id starts, so a
    blank, padded-left, capitalised, invisible-first or non-text value is refused at open (later characters: KL-*-TYPED-PARAMS)."""
    return f'{path}>="0" AND {path}<":" OR {path}>="a" AND {path}<"{{"'


def ids(path):
    """A non-empty list whose first item is text (a string, dict or number is refused, so `in` never becomes a substring match);
    r4: and that first id starts as a canonical id (lowercase ASCII letter or digit)."""
    return f'{path}>=["0"] AND {path}<[":"] OR {path}>=["a"] AND {path}<["{{"]'


def anylist(path):
    """A list (possibly empty); a string, dict or number is refused; r4: when not empty, its first id starts as a canonical id."""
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
    """Safety core shared by both records: emergency call and all-clear, stop-work hazard report and made-safe, per-class work
    refusals and their review, owner absence and hand-over. main: the record's working role; sup: the supervisor role;
    roster: the working-role roster path; classes {CLASS: (refuse op, review op, [taskIds], wording)}."""

    def __init__(self, px, main, sup, roster, classes, T, ids=None):
        self.I = ids or {"emergency": px + "20", "allclear": px + "21", "hazard": px + "22", "safe": px + "23", "absence": px + "36", "handover": px + "37"}
        self.px, self.main, self.sup, self.R, self.classes, self.T = px, main, sup, roster, classes, T
        self.OPEN = "case.status=OPEN"
        self.LIVE = "case.status!=CLOSED"
        self.PRESENT = "$actor nin @staff.absent"
        self.PRESENT_ANY = "staff.absent! OR $actor nin @staff.absent"  # any-time steps, also before set-up is checked
        self.ASSIGNED = f"$actor=@case.owner OR $actor in @{roster} AND case.owner in @staff.absent"
        self.SUP = ["$actor in @staff.supervisors", self.PRESENT]
        self.NO_EMERG = "emergency.active! OR emergency.active=false"
        self.NO_HAZ = "hazard.open! OR hazard.open=false"
        self.review_note = {}  # r3: extra guard-note text per refusal class (the guards themselves are added after assemble)

    def ref(self, C, gate=None):
        """Guards of an op of refusal class C: no refusal of the class standing, and the actor never one who refused it."""
        g = [f"refusal.{C}.standing! OR refusal.{C}.standing=false", f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]
        return [f"{gate} OR {x}" for x in g] if gate else g

    def ops(self):
        px, M, S, T = self.px, self.main, self.sup, self.T
        o = [
         (self.I["emergency"], T["emergency"], M, "escalate",
          "emergency services called (injury, fire, forklift or racking collapse, dangerous-goods spill or leak, any threat to life); "
          "any person of the role, at any time while the case is not closed, as often as needed",
          [self.LIVE], ["emergency.calls+=1", "emergency.callLog.callers<<$actor", "emergency.callLog.times<<$now", "emergency.active:=true",
                        "emergency.lastAt:=$now"],
          "any person of the role, assigned or not, rostered or not, present or not; every status but CLOSED; no roster, assignment, "
          "attestation, approval, qualification or timer; repeatable; every caller and time logged; opens an active emergency that "
          "stops physical work until a supervisor gives the all-clear", "emergency call log", "SSMM", None),
         (self.I["allclear"], T["emergency"], S, "resume",
          "all-clear after an emergency given by a supervisor on site: physical work may resume",
          [self.LIVE], ["emergency.active:=false", "emergency.allClearBy:=$actor", "emergency.allClearNo:=@emergency.calls"],
          "a rostered supervisor, present; only while an emergency is active; signed and bound to the case and the call count (a "
          "later call needs a new all-clear)", "all-clear record", "SSMM", ["all_clear"]),
         (self.I["hazard"], T["hazard"], M, "notify",
          "unsafe condition reported and work stopped (stop-work: spill, leak, blocked exit, damaged racking, unsafe load); any person "
          "of the role who is present, at any time while the case is not closed",
          [self.LIVE], ["hazard.open:=true", "hazard.no+=1", "hazard.reporters<<$actor"],
          "any present person of the role; every status but CLOSED; no roster or assignment; repeatable; message to the shift "
          "supervisor; physical work stops until a supervisor records the area made safe", "hazard report", "SSMM", None),
         (self.I["safe"], T["hazard"], S, "resume",
          "area made safe after a stop-work report and work released by a supervisor who did not report it",
          [self.LIVE], ["hazard.open:=false", "hazard.safeNo:=@hazard.no", "hazard.safeBy:=$actor"],
          "a rostered supervisor, present, never a reporter of the hazard; signed and bound to the case and the hazard number",
          "made-safe record", "SSMM", ["made_safe"]),
        ]
        for C, (rop, vop, tids, words) in self.classes.items():
            o.append((rop, tids, M, "reject",
                      f"worker's refusal of {words} recorded (right to refuse unsafe work), at any time while the case is not closed",
                      [self.LIVE], [f"refusal.{C}.standing:=true", f"refusal.{C}.no+=1", f"refusal.{C}.by<<$actor"],
                      f"any present person of the role; every status but CLOSED; every {words} step reads it: the class stops for "
                      "everyone until a supervisor reviews it, and the refusing worker is never made to do that class in this case",
                      "refusal record", "SSMM", None))
            o.append((vop, tids, S, "resume",
                      f"refusal of {words} reviewed by a supervisor and the hazard behind it resolved: the class may resume for others",
                      [self.LIVE], [f"refusal.{C}.standing:=false", f"refusal.{C}.reviewNo:=@refusal.{C}.no"],
                      "a rostered supervisor, present; only while a refusal of this class stands; signed and bound to the case and this "
                      "class's refusal number (used once); the refusing worker stays excluded from the class" + self.review_note.get(C, ""),
                      "refusal review", "SSMM",
                      ["refusal_review"]))
        o += [
         (self.I["absence"], T["absence"], M, "notify",
          "the case owner reported absent to the shift supervisor by a present colleague, so a colleague can act and the case can close",
          [self.OPEN], ["staff.absent<<@case.owner", "case.absenceReports<<$actor"],
          "a rostered, present colleague other than the owner; once per owner; message to the supervisor", "absence report", "SSMM", None),
         (self.I["handover"], T["absence"], S, "assign", f"case handed over to another rostered {M} who is present",
          [self.OPEN], ["case.owner:=$to", "case.handovers<<$to"],
          f"a rostered supervisor, present; the new owner is a rostered {M}, present, not the current owner", "hand-over log", "SSMM", None),
        ]
        return o

    def keys(self):
        px = self.px
        g = {
         self.I["emergency"]: ["emergency.calls! OR emergency.calls>=0"],
         self.I["allclear"]: self.SUP + ["emergency.active=true"],
         self.I["hazard"]: [self.PRESENT_ANY, "hazard.no! OR hazard.no>=0"],
         self.I["safe"]: self.SUP + ["hazard.open=true", "$actor nin @hazard.reporters"],
         self.I["absence"]: [f"$actor in @{self.R}", self.PRESENT, "$actor!=@case.owner", "case.owner nin @staff.absent"],
         self.I["handover"]: self.SUP + [f"$to in @{self.R}", "$to nin @staff.absent", "$to!=@case.owner"],
        }
        bind = {self.I["allclear"]: ["case.id", "emergency.calls"], self.I["safe"]: ["case.id", "hazard.no"]}
        for C, (rop, vop, tids, words) in self.classes.items():
            g[rop] = [self.PRESENT_ANY, f"refusal.{C}.by! OR $actor nin @refusal.{C}.by"]
            g[vop] = self.SUP + [f"refusal.{C}.standing=true"]
            bind[vop] = ["case.id", f"refusal.{C}.no"]
        params = {self.I["handover"]: {"to": "id"}}
        recipients = {self.I["emergency"]: ["emergency services"], self.I["hazard"]: [self.sup], self.I["absence"]: [self.sup]}
        repeatable = [self.I["emergency"], self.I["allclear"], self.I["hazard"], self.I["safe"], self.I["absence"], self.I["handover"]] + [x for v in self.classes.values() for x in v[:2]]
        return g, params, bind, recipients, repeatable

    def early_ops(self):
        return {self.I["emergency"], self.I["allclear"], self.I["hazard"], self.I["safe"]} | {x for v in self.classes.values() for x in v[:2]}

    def early_consistency(self):
        c = ["emergency.active! OR emergency.calls>=1", "hazard.open! OR hazard.no>=1",
             # r4 (A3-SR-AC11-07, A3-SF-AC11-10): a carried-in flag is a boolean, never text such as "yes"
             "emergency.active! OR emergency.active=true OR emergency.active=false", "hazard.open! OR hazard.open=true OR hazard.open=false", "hazard.reporters! OR " + ids("hazard.reporters"),
             "emergency.calls! OR emergency.calls>=0"]
        for C in self.classes:
            c += [f"refusal.{C}.standing! OR refusal.{C}.no>=1", f"refusal.{C}.by! OR " + ids(f"refusal.{C}.by"),
                  f"refusal.{C}.standing! OR refusal.{C}.standing=true OR refusal.{C}.standing=false"]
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
    spec["requiresMessage"] = list(dict.fromkeys(spec.get("requiresMessage", []) + [core.I["emergency"], core.I["hazard"], core.I["absence"]]))


# ===================================================================== 43-5071.00 Shipping, Receiving, and Inventory Clerks
CLK, SSV, DRV = "shipping and receiving clerk", "shift supervisor", "carrier driver"
SR_CLASSES = {"DG": ("SR24", "SR24c", ["20277"], "dangerous-goods handling"),
              "HANDLING": ("SR25", "SR25c", ["20278"], "materials handling (hand truck, conveyor, power tools, loading)")}
SR_T = {"emergency": ["20278"], "hazard": ["4741"], "absence": ["4740"]}
cr = Core("SR", CLK, SSV, "staff.clerks", SR_CLASSES, SR_T)
cr.review_note["DG"] = "; the reviewing supervisor is on the DG training register and not reported lapsed"
DGOK = ["ship.kind=GENERAL OR $actor in @staff.dgTrained", "ship.kind=GENERAL OR training.lapsed! OR $actor nin @training.lapsed"]
DGREF = cr.ref("DG", "ship.kind=GENERAL")
HREF = cr.ref("HANDLING")
PHYS = [cr.ASSIGNED, cr.PRESENT, cr.NO_EMERG, cr.NO_HAZ]
FIND = ("$finding=MATCH AND $un=@item.unNumber AND $cls=@item.hazClass AND $qty=@ship.qtyExpected AND $damaged=false"
        " OR $finding=DISCREPANCY AND $un=@item.unNumber AND $cls=@item.hazClass AND $qty!=@ship.qtyExpected"
        " OR $finding=DISCREPANCY AND $un=@item.unNumber AND $cls=@item.hazClass AND $damaged=true"
        " OR $finding=DG_MISMATCH AND $un!=@item.unNumber OR $finding=DG_MISMATCH AND $cls!=@item.hazClass")
OWED = "inspect.finding! OR inspect.finding!=DG_MISMATCH OR critical.escalatedNo=@inspect.no"
REINSPECT = ("inspect.finding! OR inspect.finding=DG_MISMATCH AND critical.decidedNo=@inspect.no AND critical.decision=REWORK"
             " OR inspect.finding!=DG_MISMATCH AND inspect.packNo!=@pack.no"
             # r3 F2: the lapse route is for DG shipments only; a lapsed inspector's MATCH may be re-inspected at once, a lapsed
             # inspector's DISCREPANCY only after a supervisor decided the lapse REASSIGNED (a reported lapse alone replaces no shortage)
             " OR inspect.finding=MATCH AND ship.kind=DG AND training.lapsed? AND inspect.by in @training.lapsed"
             " OR inspect.finding=DISCREPANCY AND ship.kind=DG AND training.lapsed? AND inspect.by in @training.lapsed"
             " AND lapse.decidedNo=@lapse.no AND lapse.action=REASSIGNED")
REPACK = ("pack.no=0 OR inspect.finding=DG_MISMATCH AND critical.decidedNo=@inspect.no AND critical.decision=REWORK AND inspect.packNo=@pack.no"
          " OR inspect.finding=DISCREPANCY AND inspect.packNo=@pack.no OR ship.kind=DG AND training.lapsed? AND pack.by in @training.lapsed")
LAPSE_OK = "ship.kind=GENERAL OR lapse.no! OR lapse.decidedNo=@lapse.no AND lapse.action=REASSIGNED"
# r7 (OPUS3-SR-RL3-08, LC-D49): an inbound inspection that found a discrepancy or DG mismatch is taken up with the vendor (SR04, keyed
# to its inspection number) before any new inspection may follow it, so no re-inspection (lapse route, rework route) can leave an
# earlier difference uncontacted; SR30's inbound COMPLETED rule then holds for every difference inspection of the case
VENDOR_FIRST = "case.direction=OUTBOUND OR inspect.finding! OR inspect.finding=MATCH OR discrepancy.inspectNo=@inspect.no"
NOTLAPSED = lambda who: f"ship.kind=GENERAL OR training.lapsed! OR {who} nin @training.lapsed"  # r3 F2: a DG training lapse is a DG matter

SRS = {"code": "43-5071.00", "pilotRoles": ["Warehouse and dock operations (hazardous goods pilot)", "HVAC parts and refrigerant logistics (HVAC pilot)"],
 "purpose": "Run the shipping and receiving dock safely: open one case per inbound or outbound shipment, examine contents and "
            "dangerous-goods marks against the records, record shipment data, pursue damages and shortages with the vendor, route "
            "goods to departments, requisition shipping supplies, plan method, route and rate, compute charges, prepare documents and the "
            "dangerous-goods declaration, pack and mark, book the carrier, check the driver who collects and dispatch, with emergency, "
            "stop-work and refusal routes open at all times.",
 "actors": ["Shipping and receiving clerk (case owner and colleagues on the roster)", "Shift supervisor", "Carrier driver",
            "Vendor (establishment representative)", "Carrier", "Emergency services"],
 "groups": [("G01", "Receiving and inspection", ["20276", "4739", "4741"]), ("G02", "Routing and supplies", ["20278", "4742"]),
            ("G03", "Shipping preparation", ["4737", "20277", "20279", "19834", "4744"]), ("G04", "Carrier coordination", ["4740"])],
 "journey": [("Open the shipment case at the dock", "inbound or outbound?", ["inbound", "outbound"]),
             "Plan method, route and rate, compute charges, prepare documents and the DG declaration, pack, seal and mark (outbound)",
             ("Examine contents and DG marks against the manifest, invoice or order", "contents and marks match the records?",
              ["match", "discrepancy", "DG mismatch"]),
             ("Escalate a DG mismatch; a supervisor decides", "rework or quarantine?", ["rework", "quarantine"]),
             "Record shipment data, pursue damages with the vendor, route goods to departments; book the carrier, check the driver and dispatch",
             ("Close the shipment case", "how does the case end?", ["completed", "held", "quarantined", "cancelled"])],
 "ops": [
  ("SR01", ["20276", "4737"], CLK, "initiate", "shipment case opened at the dock (inbound or outbound); shipment, item and site set-up checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "case.direction:=$direction", "pack.no:=0", "inspect.no:=0"],
   "a rostered, present clerk, who becomes the owner; every set-up value typed and bounded (ids, and the first id of each roster or "
   "list, start as canonical ids: a lowercase letter or digit, r4; rosters and lists are lists; numbers real and in range; carried-in "
   "flags are booleans, r4); workflow state carried in is refused", "case log", "SSMM", None),
  ("SR02", ["20276"], CLK, "inspect",
   "shipment contents examined and compared with the records (manifest, invoice or order): quantity, damage, and for dangerous goods the "
   "UN number and hazard class marked on each package against the item's safety data; outbound, the packed shipment checked by "
   "someone other than the packer",
   [cr.OPEN], ["inspect.no+=1", "inspect.finding:=$finding", "inspect.by:=$actor", "inspect.qty:=$qty", "inspect.damaged:=$damaged",
               "inspect.packNo:=@pack.no", "inspect.log<<$finding", "inspect.qtyLog<<$qty", "inspect.damagedLog<<$damaged",
               "inspect.byLog<<$actor"],
   "a rostered, present clerk; DG training current for a DG shipment; no active emergency or open hazard; no DG or handling refusal "
   "standing and never a worker who refused; the finding must match the observed values; a DG mismatch is owed: no new inspection "
   "until it is escalated and a supervisor decided rework; a DG shipment's inspection by an inspector since reported lapsed is redone "
   "(a recorded discrepancy only after the supervisor decided the lapse REASSIGNED), a general shipment's never on a lapse report; "
   "outbound only after packing and never by the packer; r7 (OPUS3-SR-RL3-08): every inspection's finding, quantity, damage and "
   "inspector stay logged (inspect.log, qtyLog, damagedLog, byLog; the latest values never erase an earlier one), and on an inbound "
   "shipment an inspection that found a discrepancy or DG mismatch is never followed by a new inspection before the vendor was "
   "contacted about it (SR04 for that inspection number)",
   "inspection record", "SSMM", None),
  ("SR03", ["4739"], CLK, "capture", "shipment data recorded for reporting and accounts: weight, quantity, damages and discrepancies",
   [cr.OPEN], ["record.weightKg:=$weightKg", "record.qty:=@inspect.qty", "record.damaged:=@inspect.damaged", "record.finding:=@inspect.finding",
               "record.inspectNo:=@inspect.no", "record.log<<@inspect.no"],
   "owner or cover, present; after an inspection; once per inspection number (taken again only after a new inspection, which it then "
   "replaces as the current record; r7: every inspection number recorded stays logged in record.log, and every finding stays in inspect.log)", "shipment record", "SSMM", None),
  ("SR04", ["4741"], CLK, "notify",
   "vendor's representative contacted to rectify damages, shortages or nonconformance found at inspection (also after the case closed)",
   ["case.status in OPEN|CLOSED"], ["discrepancy.ref:=$ref", "discrepancy.by:=$actor", "discrepancy.inspectNo:=@inspect.no",
                                     "discrepancy.log<<@inspect.no", "discrepancy.refs<<$ref"],
   "a rostered, present clerk; only while the latest inspection is a discrepancy or DG mismatch; only to this shipment's vendor; once per "
   "inspection number (a later inspection that again finds a difference needs its own contact); a declared post-close duty; r7: every "
   "contact is logged with the inspection number it answers (discrepancy.log) and has its own reference, never one used before in "
   "this case (discrepancy.refs); on an inbound shipment the contact is made before any new inspection (SR02)", "correspondence log", "SSMM", None),
  ("SR05", ["20278"], CLK, "move",
   "inbound goods delivered or routed to the receiving department by hand truck, conveyor or sorting bins; dangerous goods only to a "
   "dangerous-goods store",
   [cr.OPEN], ["delivery.dept:=$dept", "delivery.location:=$location", "delivery.done:=true", "delivery.by:=$actor"],
   "owner or cover, present; inbound; inspection found no DG mismatch; a damaged DG package is never routed (it stays for the vendor or "
   "quarantine); DG training current and a DG store for dangerous goods; no "
   "active emergency or open hazard; no handling or DG refusal standing; dangerous goods never on the check of an inspector since "
   "reported lapsed (re-inspect first); signed move log", "move log", "SSMM", ["move_log"]),
  ("SR06", ["4742"], CLK, "request", "shipping materials and supplies requisitioned to keep stock (packing, labels, DG packaging)",
   [cr.OPEN], ["req.status:=REQUESTED", "req.itemId:=$itemId", "req.amount:=$amount", "req.requestedBy:=$actor", "req.no+=1"],
   "a rostered, present clerk; an item id from the supply catalogue; an item declined before is refused (no resubmission to another "
   "supervisor); one open requisition at a time; message to the supervisor", "requisition", "SSMM", None),
  ("SR07", ["4742"], SSV, "approve", "requisition approved within the remaining budget; the supplies are received and stored",
   [cr.OPEN, "req.status=REQUESTED"], ["req.status:=APPROVED", "req.decidedBy:=$actor", "budget.spent+=@req.amount"],
   "a rostered, present supervisor who did not request it; amount within the remaining budget; once per requisition (only while it "
   "is REQUESTED)", "requisition decision", "SSMM", None),
  ("SR08", ["4742"], SSV, "reject", "requisition declined; the item is remembered by its catalogue id so it is not asked again in this case",
   [cr.OPEN, "req.status=REQUESTED"], ["req.status:=DECLINED", "req.declinedItems<<@req.itemId", "req.declineReason:=$reason", "req.decidedBy:=$actor"],
   "a rostered, present supervisor who did not request it; once per requisition (only while it is REQUESTED)", "requisition decision",
   "SSMM", None),
  ("SR09", ["20279", "19834"], CLK, "plan",
   "shipping method, route, carrier and rate determined, routes compared for the least environmental impact; a DG shipment only by a "
   "carrier approved for dangerous goods",
   [cr.OPEN], ["route.method:=$method", "route.carrier:=$carrier", "route.envChoice:=$envChoice", "route.plannedBy:=$actor",
               "route.carriers<<$carrier", "route.planNo+=1", "route.methods<<$method"],
   "owner or cover, present; outbound; carrier on the approved list (DG-approved for DG); DG training current for a DG shipment; r5: "
   "re-planned only before dispatch and only with a carrier not planned before in this case (a carrier that failed to collect is "
   "replaced, every planned carrier is logged); r6: every plan is numbered (route.planNo) and its method logged, and the shipping "
   "documents are redone for the new plan before dispatch", "routing plan", "SSMM", None),
  ("SR10", ["4744"], CLK, "price", "shipping, storage or demurrage charge computed from the price list",
   [cr.OPEN], ["charges.amount:=$charge", "charges.kind:=$kind"],
   "owner or cover, present; within the price list's maximum; outbound after the route is planned, or inbound storage/demurrage; once",
   "charge record", "SSMM", None),
  ("SR11", ["4737"], CLK, "transform",
   "shipping documents prepared (bill of lading, shipping order) with the dangerous-goods declaration: UN number and hazard class from "
   "the item's safety data, signed by the shipper",
   [cr.OPEN], ["docs.ref:=$docRef", "docs.unNumber:=$un", "docs.hazClass:=$cls", "docs.by:=$actor", "docs.planNo:=@route.planNo",
               "docs.log<<$docRef"],
   "owner or cover, present; outbound after routing; DG training current for a DG shipment; UN number and class equal the item "
   "master; redone only on a DG shipment when the declarer's training lapsed, or, r6, after a re-plan (the documents are made for "
   "the plan in force: docs.planNo; every set of documents is logged); r7 (OPUS3-SR-DOC-01): every set of documents has a new "
   "reference never used before in this case (docs.log), and the signed declaration is bound to the plan number (route.planNo) as well "
   "as the case and shipment, so the documents of an earlier plan cannot be presented again as the redo", "shipper's declaration", "SSMM",
   ["shipper_declaration"]),
  ("SR12", ["20277"], CLK, "handle",
   "materials packed, sealed, labelled and marked (UN number, hazard class label) with hand or power tools or postage meter",
   [cr.OPEN], ["pack.no+=1", "pack.by:=$actor", "pack.markedUn:=$markedUn", "pack.markedCls:=$markedCls"],
   "owner or cover, present; outbound after the documents; marks equal the declaration; DG training current; no active emergency or "
   "open hazard; no handling or DG refusal standing; repacked only after a check found a count discrepancy in the current pack, a "
   "supervisor's rework decision, or on a DG shipment when the packer's training lapsed", "packing record", "SSMM", ["packing_record"]),
  ("SR13", ["4740"], CLK, "notify", "carrier's representative contacted to book the collection and give shipping instructions",
   [cr.OPEN], ["booking.carrier:=@route.carrier", "booking.pickupRef:=$pickupRef", "booking.by:=$actor", "booking.refs<<$pickupRef",
               "booking.carriers<<@route.carrier"],
   "owner or cover, present; after routing; message only to the planned carrier; DG-approved carrier and DG training current for a "
   "DG shipment; r5: booked again only before dispatch and only after a re-plan with another carrier, with a new pickup reference "
   "(every booking logged)", "booking confirmation", "SSMM", None),
  ("SR14", ["4740"], CLK, "verify",
   "carrier driver's identity and authority to collect on the carrier's behalf checked against the carrier's driver list and the "
   "booking's pickup reference; the driver is recorded",
   [cr.OPEN], ["pickup.proxyId:=$proxyId", "pickup.ref:=$pickupRef", "pickup.checkedBy:=$actor", "pickup.checkedIds<<$proxyId"],
   "a rostered, present clerk who is not the driver; the driver is on the carrier's driver list and is not staff; the pickup reference "
   "equals the booking; never a second check of the driver currently recorded for the same pickup reference (a substitute, a "
   "returning first driver, or the driver of a new booking, r5, is checked again and every checked driver is logged); before dispatch", "driver check", "SSMM", None),
  ("SR15", ["4740", "20278"], CLK, "transfer",
   "shipment loaded and handed to the checked driver, who signs for it",
   [cr.OPEN], ["dispatch.done:=true", "dispatch.by:=$actor", "dispatch.driver:=@pickup.proxyId", "dispatch.packNo:=@pack.no"],
   "owner or cover, present, never the checker; outbound; the latest check is a match of the current pack; documents done; the driver "
   "checked for this booking signs; for a DG shipment DG training current, DG-approved carrier, packer, checker and declarer not "
   "lapsed, any lapse decided REASSIGNED; no active emergency or open hazard; no handling or DG refusal standing; the dispatched pack "
   "number is recorded (r4); r5: the booking is with the currently planned carrier; r6: the documents were made for the plan in "
   "force (never the documents of a carrier or mode replaced by a re-plan)", "driver's receipt", "SSMM",
   ["driver_receipt"]),
  ("SR26", ["20276", "4741"], CLK, "escalate", "dangerous-goods mismatch (UN number or hazard class) escalated to the shift supervisor",
   [cr.OPEN], ["critical.escalatedNo:=@inspect.no", "critical.escalatedAt:=$now"],
   "any rostered, present clerk; only while the latest inspection is a DG mismatch; once per inspection number", "escalation log", "SSMM", None),
  ("SR27", ["20276"], SSV, "approve",
   "supervisor's decision on the escalated dangerous-goods mismatch: rework (correct marks or papers, then re-inspect) or quarantine",
   [cr.OPEN], ["critical.decidedNo:=@inspect.no", "critical.decision:=$decision", "critical.decidedBy:=$actor",
               "critical.decisionLog<<$decision"],
   "a rostered, present supervisor on the DG training register and not reported lapsed, never the inspector; only for the escalated "
   "current inspection; one decision per inspection number "
   "(a quarantine cannot be re-decided); signed and bound to the case and the inspection number", "DG decision", "SSMM", ["dg_decision"]),
  ("SR28", ["4737", "20277"], CLK, "escalate",
   "a lapse in a person's dangerous-goods training found (training past its renewal date) and reported to the shift supervisor",
   [cr.OPEN], ["training.lapsed<<$staffId", "lapse.no+=1", "lapse.staffId:=$staffId", "lapse.noticedBy:=$actor"],
   "any rostered, present clerk; the person is staff; once per person; from then on that person does no DG step and DG work they "
   "did must be redone before dispatch; r7: the person is on the DG training register (staff.dgTrained: only a held DG training can "
   "lapse); the renewal date the clerk reads is on that register, outside this record (externalAuthorities training.lapsed)",
   "training lapse report", "SSMM", None),
  ("SR29", ["4737"], SSV, "approve", "supervisor's decision on a reported DG training lapse: DG duties reassigned, or the shipment held",
   [cr.OPEN], ["lapse.decidedNo:=@lapse.no", "lapse.action:=$action", "lapse.decidedBy:=$actor", "lapse.decisions+=1",
               "lapse.actionLog<<$action"],
   "a rostered, present supervisor who is not on the lapsed list (never a lapsed person, whichever report is latest); one decision "
   "covers every lapse reported up to its number; once per lapse report number; once HOLD, only HOLD again; signed; r7: DG duties "
   "are reassigned at most twice in a case (the third lapse decision can only be HOLD; every decision logged in lapse.actionLog)",
   "lapse decision", "SSMM", ["lapse_decision"]),
  ("SR30", ["20276", "4737"], CLK, "complete", "shipment case closed with its outcome",
   [cr.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; never while a DG mismatch is unescalated; COMPLETED only after dispatch or delivery, never after a "
   "quarantine decision or a lapse decision HOLD, never with an active emergency, an open stop-work hazard or a standing unreviewed "
   "refusal, for an inbound shipment whose latest inspection did not match only after the vendor was contacted about that inspection "
   "(r7: and, since an inbound difference is contacted before any new inspection, every inbound inspection that found a discrepancy "
   "or DG mismatch has its vendor contact in discrepancy.log), and "
   "never on a shipment record older than the latest inspection; r4: never while the latest inspection is a DG mismatch (after a "
   "REWORK decision a new inspection comes first), and outbound only on a MATCH of the pack that was dispatched; "
   "QUARANTINED only on a quarantine decision; CANCELLED only before "
   "any inspection or packing; an undecided DG mismatch or training lapse or a pending requisition closes only as HELD; needs no "
   "supervisor step", "close record", "SSMM", None)],
 "guards": {
  "SR02": ["$actor in @staff.clerks", cr.PRESENT, cr.NO_EMERG, cr.NO_HAZ] + DGOK + DGREF
          + [REINSPECT, "case.direction=INBOUND OR pack.no>=1", "case.direction=INBOUND OR $actor!=@pack.by", FIND,
             VENDOR_FIRST],  # r7 OPUS3-SR-RL3-08
  "SR03": [cr.ASSIGNED, cr.PRESENT, "inspect.no>=1", "record.inspectNo! OR record.inspectNo!=@inspect.no"],
  "SR04": ["$actor in @staff.clerks", cr.PRESENT, "inspect.finding in DISCREPANCY|DG_MISMATCH",
           "discrepancy.inspectNo! OR discrepancy.inspectNo!=@inspect.no",
           "discrepancy.refs! OR $ref nin @discrepancy.refs"],  # r7 sweep (OPUS3-SR-DOC-01 class): a new reference per contact
  "SR05": PHYS + HREF + DGOK + DGREF + ["case.direction=INBOUND", "inspect.finding in MATCH|DISCREPANCY", "$dept in @site.departments",
                                       "ship.kind=GENERAL OR $location in @site.dgStores", "ship.kind=GENERAL OR inspect.damaged=false", LAPSE_OK,
                                       "ship.kind=GENERAL OR training.lapsed! OR inspect.by nin @training.lapsed"],
  "SR06": ["$actor in @staff.clerks", cr.PRESENT, "$itemId in @catalog.supplyItems", "req.status! OR req.status!=REQUESTED",
           "req.declinedItems! OR $itemId nin @req.declinedItems"],
  "SR07": cr.SUP + ["req.status=REQUESTED", "$actor!=@req.requestedBy", "req.amount<=@budget.limit-@budget.spent"],
  "SR08": cr.SUP + ["req.status=REQUESTED", "$actor!=@req.requestedBy"],
  "SR09": [cr.ASSIGNED, cr.PRESENT, "case.direction=OUTBOUND", "$carrier in @carriers.approved",
           "ship.kind=GENERAL OR $carrier in @carriers.dgApproved",
           # r5 OPUS-SR-LIVE-06: re-planned before dispatch with a carrier not planned before (keyed per carrier, history kept)
           "route.carrier! OR dispatch.done! AND $carrier nin @route.carriers"] + DGOK,
  "SR10": [cr.ASSIGNED, cr.PRESENT, "$charge<=@rates.maxCharge", "case.direction=INBOUND OR route.carrier?",
           "case.direction=OUTBOUND OR $kind!=SHIPPING"],
  "SR11": [cr.ASSIGNED, cr.PRESENT, "case.direction=OUTBOUND", "route.carrier?", "$un=@item.unNumber", "$cls=@item.hazClass",
           "docs.ref! OR docs.planNo!=@route.planNo OR ship.kind=DG AND training.lapsed? AND docs.by in @training.lapsed",
           "docs.log! OR $docRef nin @docs.log"] + DGOK,  # r7 OPUS3-SR-DOC-01: a redo is a new set of documents
  "SR12": PHYS + HREF + DGOK + DGREF + ["case.direction=OUTBOUND", "docs.ref?", "$markedUn=@docs.unNumber", "$markedCls=@docs.hazClass",
                                       NOTLAPSED("docs.by"), REPACK],
  "SR13": [cr.ASSIGNED, cr.PRESENT, "route.carrier?", "ship.kind=GENERAL OR route.carrier in @carriers.dgApproved",
           "booking.pickupRef! OR dispatch.done! AND booking.carrier!=@route.carrier",  # r5: one booking per planned carrier
           "booking.refs! OR $pickupRef nin @booking.refs"] + DGOK,
  "SR14": ["$actor in @staff.clerks", cr.PRESENT, "$actor!=$proxyId", "$proxyId in @carriers.drivers", "$proxyId nin @staff.all",
           "$pickupRef=@booking.pickupRef", "pickup.proxyId! OR $proxyId!=@pickup.proxyId OR $pickupRef!=@pickup.ref", "dispatch.done!"],
  "SR15": PHYS + HREF + DGOK + DGREF + ["case.direction=OUTBOUND", "inspect.finding=MATCH", "inspect.packNo=@pack.no", "$actor!=@inspect.by",
                                       "docs.ref?", "pickup.ref=@booking.pickupRef", "ship.kind=GENERAL OR booking.carrier in @carriers.dgApproved",
                                       "booking.carrier=@route.carrier",  # r5: after a re-plan, the new carrier is booked first
                                       "docs.planNo=@route.planNo",  # r6 OPUS2-SR-DOC-01: documents made for the plan in force
                                       NOTLAPSED("pack.by"), NOTLAPSED("inspect.by"), NOTLAPSED("docs.by"), LAPSE_OK],
  "SR26": ["$actor in @staff.clerks", cr.PRESENT, "inspect.finding=DG_MISMATCH", "critical.escalatedNo! OR critical.escalatedNo!=@inspect.no"],
  "SR27": cr.SUP + ["critical.escalatedNo=@inspect.no", "critical.decidedNo! OR critical.decidedNo!=@inspect.no", "$actor!=@inspect.by",
                    "$actor in @staff.dgTrained", "training.lapsed! OR $actor nin @training.lapsed"],
  "SR28": ["$actor in @staff.clerks", cr.PRESENT, "$staffId in @staff.all", "training.lapsed! OR $staffId nin @training.lapsed",
           "$staffId in @staff.dgTrained"],  # r7 OPUS3-SR-RL3-08: a lapse is of a DG training held on the register
  "SR29": cr.SUP + ["lapse.no>=1", "lapse.decidedNo! OR lapse.decidedNo!=@lapse.no", "$actor!=@lapse.staffId",
                    "lapse.action! OR lapse.action!=HOLD OR $action=HOLD", "training.lapsed! OR $actor nin @training.lapsed",
                    "$action=HOLD OR lapse.decisions! OR lapse.decisions<2"],  # r7: at most two reassignments per case
  "SR30": [cr.ASSIGNED, cr.PRESENT, OWED,
           "inspect.finding! OR inspect.finding!=DG_MISMATCH OR critical.decidedNo=@inspect.no OR $outcome=HELD",
           "$outcome!=COMPLETED OR dispatch.done=true OR delivery.done=true",
           "$outcome!=QUARANTINED OR critical.decision=QUARANTINE AND critical.decidedNo=@inspect.no",
           "$outcome!=CANCELLED OR inspect.no=0 AND pack.no=0",
           "lapse.no! OR lapse.decidedNo=@lapse.no OR $outcome=HELD",
           "$outcome!=COMPLETED OR critical.decision! OR critical.decision!=QUARANTINE",
           "$outcome!=COMPLETED OR " + cr.NO_EMERG, "$outcome!=COMPLETED OR " + cr.NO_HAZ,
           "$outcome!=COMPLETED OR refusal.DG.standing! OR refusal.DG.standing=false",
           "$outcome!=COMPLETED OR refusal.HANDLING.standing! OR refusal.HANDLING.standing=false",
           "req.status! OR req.status!=REQUESTED OR $outcome=HELD",
           "$outcome!=COMPLETED OR case.direction=OUTBOUND OR inspect.finding! OR inspect.finding=MATCH OR discrepancy.inspectNo=@inspect.no",
           "$outcome!=COMPLETED OR lapse.action! OR lapse.action!=HOLD",
           "$outcome!=COMPLETED OR record.inspectNo! OR record.inspectNo=@inspect.no",
           # r4 R4-1 (A3-SR-AC06-10/11): COMPLETED never rests on a DG mismatch, decided REWORK or not: a rework is followed by a new
           # inspection (SR02, this case's own op, after the decision) before the case completes, inbound and outbound
           "$outcome!=COMPLETED OR inspect.finding! OR inspect.finding!=DG_MISMATCH",
           # r4 R4-1 sweep: an outbound shipment completes only when the latest check is a MATCH of the very pack that was dispatched
           # (dispatch.packNo, written by SR15): a check after dispatch that found a difference, or a repack after dispatch, is not it
           "$outcome!=COMPLETED OR case.direction=INBOUND OR inspect.finding=MATCH AND inspect.packNo=@dispatch.packNo"]},
 "params": {"SR01": {"direction": "enum INBOUND|OUTBOUND"},
            "SR02": {"un": "id", "cls": "id", "qty": "num 0..1000000", "damaged": "bool", "finding": "enum MATCH|DISCREPANCY|DG_MISMATCH"},
            "SR03": {"weightKg": "num 0.01..100000"}, "SR04": {"ref": "id"}, "SR05": {"dept": "id", "location": "id"},
            "SR06": {"itemId": "id", "amount": "num 1..100000"}, "SR08": {"reason": "enum OVER_BUDGET|NOT_NEEDED|WRONG_ITEM"},
            "SR09": {"method": "enum ROAD|SEA|AIR|COURIER", "carrier": "id", "envChoice": "enum LOWEST_IMPACT|OTHER_REQUIRED"},
            "SR10": {"charge": "num 0..1000000", "kind": "enum SHIPPING|STORAGE|DEMURRAGE"},
            "SR11": {"docRef": "id", "un": "id", "cls": "id"}, "SR12": {"markedUn": "id", "markedCls": "id"},
            "SR13": {"pickupRef": "id"}, "SR14": {"proxyId": "id", "pickupRef": "id"},
            "SR27": {"decision": "enum REWORK|QUARANTINE"}, "SR28": {"staffId": "id"}, "SR29": {"action": "enum REASSIGNED|HOLD"},
            "SR30": {"outcome": "enum COMPLETED|HELD|QUARANTINED|CANCELLED"}},
 "bind": {"SR05": ["case.id", "ship.id"], "SR11": ["case.id", "ship.id", "route.planNo"], "SR12": ["case.id", "ship.id", "pack.no"],
          "SR15": ["case.id", "ship.id", "pickup.ref", "pickup.proxyId"], "SR27": ["case.id", "inspect.no"], "SR29": ["case.id", "lapse.no"]},
 "attestRoles": {"driver_receipt": DRV}, "attestSigner": {"driver_receipt": "@pickup.proxyId"},
 "recipients": {"SR04": "@ship.vendor", "SR06": [SSV], "SR13": "@route.carrier", "SR26": [SSV], "SR28": [SSV]},
 "repeatable": ["SR02", "SR03", "SR04", "SR06", "SR07", "SR08", "SR09", "SR11", "SR12", "SR13", "SR14", "SR26", "SR27", "SR28", "SR29"],
 "requiresMessage": ["SR04", "SR06", "SR13", "SR26", "SR28"],
 "decides": {"SR01": (0, "direction", {"INBOUND": "inbound", "OUTBOUND": "outbound"}),
             "SR02": (2, "finding", {"MATCH": "match", "DISCREPANCY": "discrepancy", "DG_MISMATCH": "DG mismatch"}),
             "SR27": (3, "decision", {"REWORK": "rework", "QUARANTINE": "quarantine"}),
             "SR30": (5, "outcome", {"COMPLETED": "completed", "HELD": "held", "QUARANTINED": "quarantined", "CANCELLED": "cancelled"})},
 "branch": {},
 "externalAuthorities": {"carriers.approved": "the carrier vendor list kept by purchasing (a set-up input, never written by a clerk)",
                         "carriers.dgApproved": "carriers approved for dangerous goods on the carrier vendor list (set-up input)",
                         "training.lapsed": "r7 (OPUS3-SR-RL3-08): the DG training register's renewal dates, kept by the site safety officer "
                                            "outside this record; SR28 records a lapse a clerk read off that register, only for a person on "
                                            "it (staff.dgTrained); a lapse already on the register at set-up may be carried in (KL-SR-LAPSE)"},
 "people": {"c1": (CLK, []), "c2": (CLK, []), "c3": (CLK, []), "c4": (CLK, []), "c9": (CLK, []), "s1": (SSV, []), "s2": (SSV, []),
            "d1": (DRV, []), "d2": (DRV, [])},
 "dutyStates": {"G01": ["ARRIVED", "INSPECTED", "DISCREPANCY_FOUND", "DG_MISMATCH_OWED", "RECORDED"],
                "G02": ["TO_ROUTE", "DELIVERED", "REQUISITIONED", "SUPPLIES_STORED"],
                "G03": ["ROUTE_PLANNED", "CHARGED", "DECLARED", "PACKED_AND_MARKED", "CHECKED"],
                "G04": ["BOOKED", "DRIVER_CHECKED", "DISPATCHED", "HELD"]},
 "dataObjects": [("Shipment case", True, ["G01", "G03"], ["caseId", "direction", "owner", "status", "outcome"]),
                 ("Inspection", True, ["G01"], ["inspectNo", "finding", "unNumber", "hazClass", "qty", "by", "packNo"]),
                 ("DG declaration and pack", True, ["G03"], ["docRef", "unNumber", "hazClass", "packNo", "packedBy", "markedUn"]),
                 ("Carrier booking and pickup", True, ["G04"], ["carrier", "pickupRef", "driverId", "checkedBy", "dispatchedBy"]),
                 ("Training lapse", True, ["G03"], ["staffId", "lapseNo", "decision", "decidedBy"])],
 "measures": [("DG steps by untrained or lapsed staff", "dangerous-goods steps recorded by someone off the training register or lapsed (target 0)", "lower"),
              ("DG mismatches escalated", "DG mismatches escalated before the next inspection or closure / DG mismatches", "higher"),
              ("receiving discrepancies resolved", "discrepancies taken up with the vendor within 2 working days / discrepancies", "higher"),
              ("emergency calls refused", "emergency calls the system refused while a case was open (target 0)", "lower")],
 "boundaries": ["A call to emergency services, a stop-work hazard report and a worker's refusal of unsafe work are never refused while the case is open; the emergency call needs no roster, approval or attestation.",
                "Dangerous goods are inspected, declared, packed, marked, booked and dispatched only by staff on the DG training register and never by anyone recorded lapsed; carriers must be DG-approved.",
                "The checker is never the packer, the dispatcher never the checker, a supervisor never decides on their own inspection or lapse, and a requisition is never approved by the person who asked."],
 "tt": ("OPEN_QUESTION", "Which dangerous-goods rules apply in Trinidad and Tobago (IMDG Code for sea, IATA DGR for air, the Occupational Safety and "
                         "Health Act 2004 duties to train and to allow refusal of unsafe work) and the training renewal period are not confirmed "
                         "from primary text here (D8); counsel and the site's safety officer to confirm.")}
SRS["software"] = ["Bill of lading software", "Barcode labeling software", "ADi SmartBOL", "Accuship Star System"]
assemble(SRS, cr)
# r3 F3: the supervisor who lifts a DG refusal is on the DG training register and not reported lapsed (as SR27)
SRS["guards"]["SR24c"] = SRS["guards"]["SR24c"] + ["$actor in @staff.dgTrained", "training.lapsed! OR $actor nin @training.lapsed"]
SRS["guards"]["SR01"] = (["$actor in @staff.clerks", cr.PRESENT,
                          CANON1("case.id"), CANON1("ship.id"), CANON1("ship.vendor"), CANON1("item.sku"), CANON1("item.unNumber"), CANON1("item.hazClass"),
                          "ship.kind in DG|GENERAL", "ship.kind=DG OR item.unNumber=none", "ship.kind=GENERAL OR item.unNumber!=none",
                          "ship.kind=GENERAL OR item.hazClass!=none",
                          "ship.kind=DG OR item.hazClass=none",  # r5 OPUS-SR-DG-01
                          ids("staff.clerks"), ids("staff.supervisors"), ids("staff.all"), anylist("staff.dgTrained"), anylist("staff.absent"),
                          ids("carriers.approved"), anylist("carriers.dgApproved"), ids("carriers.drivers"), ids("site.departments"),
                          anylist("site.dgStores"), ids("catalog.supplyItems"),
                          "training.lapsed! OR " + anylist("training.lapsed"), "req.declinedItems! OR " + anylist("req.declinedItems"),
                          "budget.spent<=@budget.limit"]
                         + real("ship.qtyExpected", 1, 1000000) + real("rates.maxCharge", 0, 1000000) + real("budget.limit", 0, 1000000)
                         + real("budget.spent", 0, 1000000))
SRS["guards"]["SR01"] += cr.workflow_absent(SRS, "SR01", keep=("staff.absent", "training.lapsed", "req.declinedItems", "budget.spent"))
add_run_counters(SRS)

# ---- SR scenarios ----
SI = {"case": {"id": "sh-2001", "status": "NEW"},
      "ship": {"id": "shp-77", "kind": "DG", "vendor": "vendor-a", "qtyExpected": 40},
      "item": {"sku": "r410a-11", "unNumber": "un3163", "hazClass": "2.2"},
      "staff": {"clerks": ["c1", "c2", "c3", "c4"], "supervisors": ["s1", "s2"], "all": ["c1", "c2", "c3", "c4", "c9", "s1", "s2"],
                "dgTrained": ["c1", "c2", "c4", "s1", "s2"], "absent": []},
      "carriers": {"approved": ["island-freight", "caribe-haulage"], "dgApproved": ["island-freight"], "drivers": ["d1", "d2"]},
      "site": {"departments": ["hvac-service", "maintenance"], "dgStores": ["dg-cage-1"]},
      "catalog": {"supplyItems": ["un-box-4g", "label-2.2", "stretch-wrap"]},
      "rates": {"maxCharge": 900}, "budget": {"limit": 2000, "spent": 300}}
SGEN = init_of(SI, ship__kind="GENERAL", item__unNumber="none", item__hazClass="none", item__sku="filter-20")
UN, CL_ = "un3163", "2.2"
OPEN_ = lambda d="INBOUND", by="c1": E("SR01", {"direction": d}, None, None, by)
INSP = lambda finding="MATCH", by="c1", un=UN, cls=CL_, qty=40, dmg=False: E("SR02", {"un": un, "cls": cls, "qty": qty, "damaged": dmg, "finding": finding}, None, None, by)
REC = lambda by="c1": E("SR03", {"weightKg": 520}, None, None, by)
VENDOR = lambda by="c1", ref="ncr-1": E("SR04", {"ref": ref}, None, ("vendor-a", "damage and shortage at receipt"), by)
DELIV = lambda by="c1", loc="dg-cage-1": E("SR05", {"dept": "hvac-service", "location": loc}, ["move_log"], None, by)
REQ = lambda item="un-box-4g", amt=150, by="c1": E("SR06", {"itemId": item, "amount": amt}, None, (SSV, "supplies requisition"), by)
APPR = lambda by="s1": E("SR07", None, None, None, by)
DECL = lambda by="s1": E("SR08", {"reason": "NOT_NEEDED"}, None, None, by)
PLAN = lambda by="c1", carrier="island-freight", env="LOWEST_IMPACT", m="ROAD": E("SR09", {"method": m, "carrier": carrier, "envChoice": env}, None, None, by)
PRICE = lambda by="c1", kind="SHIPPING", amt=240: E("SR10", {"charge": amt, "kind": kind}, None, None, by)
DOCS = lambda by="c1", un=UN, cls=CL_, ref="bol-9": E("SR11", {"docRef": ref, "un": un, "cls": cls}, ["shipper_declaration"], None, by)
PACK = lambda by="c1", un=UN, cls=CL_: E("SR12", {"markedUn": un, "markedCls": cls}, ["packing_record"], None, by)
BOOK = lambda by="c1", to="island-freight", ref="pu-55": E("SR13", {"pickupRef": ref}, None, (to, "collection booking and DG instructions"), by)
DRIVER = lambda by="c2", px="d1", ref="pu-55": E("SR14", {"proxyId": px, "pickupRef": ref}, None, None, by)
DISP = lambda by="c1": E("SR15", None, ["driver_receipt"], None, by)
CALL = lambda by="c1": E("SR20", None, None, ("emergency services", "forklift collision at the dock, worker injured"), by)
ALLCLR = lambda by="s1": E("SR21", None, ["all_clear"], None, by)
HAZ = lambda by="c1": E("SR22", None, None, (SSV, "leaking cylinder at bay 3, work stopped"), by)
SAFE = lambda by="s1": E("SR23", None, ["made_safe"], None, by)
RDG = lambda by="c2": E("SR24", None, None, None, by)
RDGc = lambda by="s1": E("SR24c", None, ["refusal_review"], None, by)
RH = lambda by="c2": E("SR25", None, None, None, by)
RHc = lambda by="s1": E("SR25c", None, ["refusal_review"], None, by)
ESC = lambda by="c1": E("SR26", None, None, (SSV, "DG mismatch: UN number or class differs from the safety data"), by)
DEC = lambda d="REWORK", by="s1": E("SR27", {"decision": d}, ["dg_decision"], None, by)
LAPSE = lambda who="c1", by="c2": E("SR28", {"staffId": who}, None, (SSV, "DG training lapsed"), by)
LDEC = lambda a="REASSIGNED", by="s1": E("SR29", {"action": a}, ["lapse_decision"], None, by)
ABS = lambda by="c2": E("SR36", None, None, (SSV, "case owner absent"), by)
HAND = lambda to="c3", by="s1": E("SR37", {"to": to}, None, None, by)
CLOSE = lambda outcome="COMPLETED", by="c1": E("SR30", {"outcome": outcome}, None, None, by)
CLOSED = {"case.status": "CLOSED"}

S_IN_GEN = "S1-inbound-general-match-recorded-delivered"
S_IN_DG = "S2-inbound-DG-short-vendor-contacted-delivered-to-DG-cage-supplies-approved"
S_OUT_DG = "S3-outbound-DG-planned-declared-packed-checked-booked-driver-checked-dispatched"
S_QUAR = "S4-inbound-DG-mismatch-escalated-quarantined"
S_REWORK = "S5-outbound-DG-mismatch-rework-repacked-rechecked-dispatched"
S_HELD = "S6-DG-mismatch-escalated-undecided-closed-held"
S_EMERG = "S7-emergency-before-open-two-calls-all-clear-cancelled"
S_HAZ = "S8-stop-work-hazard-made-safe-then-delivery"
S_RDG = "S9-DG-refusal-reviewed-refuser-excluded-colleague-delivers"
S_RH = "S10-handling-refusal-standing-closed-held"
S_LAPSE = "S11-packer-training-lapse-reassigned-repacked-rechecked-dispatched"
S_ABS = "S12-owner-absent-colleague-acts-supervisor-hands-over"
S_REQ = "S13-requisition-declined-remembered-other-item-approved"
S_LHOLD = "S14-training-lapse-held-closed-held"
S_OUT_GEN = "S15-outbound-general-by-untrained-clerk-dispatched"
S_EM_OFF = "S16-emergency-by-absent-unrostered-clerk"

_s3 = timed([OPEN_("OUTBOUND"), PLAN(), PRICE(), DOCS(), PACK(), INSP(by="c2"), REC(), BOOK(), DRIVER(), DISP(), CLOSE()])
_s5 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP("DG_MISMATCH", by="c2", cls="2.1"), ESC("c2"), DEC("REWORK"), PACK(),
             INSP(by="c2"), BOOK(), DRIVER(), DISP(), CLOSE()])
_s11 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), LAPSE("c1", "c2"), LDEC("REASSIGNED"), HAND("c4", "s1"),
              DOCS("c4", ref="bol-10"), PACK("c4"), INSP(by="c2"), BOOK("c4"), DRIVER("c2"), DISP("c4"), CLOSE(by="c4")])  # r7: new docRef
SRS["scenarios"] = [
 (S_IN_GEN, None, None, SGEN, timed([OPEN_(), INSP(un="none", cls="none"), REC(), DELIV(loc="bay-2"), CLOSE()]),
  [(0, {"case.status": "OPEN", "case.owner": "c1"}), (1, {"inspect.finding": "MATCH", "inspect.no": 1})],
  dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True, "record.weightKg": 520}), []),
 (S_IN_DG, None, None, SI, timed([OPEN_(), INSP("DISCREPANCY", qty=36), REC(), VENDOR(), DELIV(), REQ(), APPR(), PRICE(kind="STORAGE", amt=60),
                                  CLOSE()]),
  [(1, {"inspect.finding": "DISCREPANCY"}), (4, {"delivery.location": "dg-cage-1"}), (6, {"req.status": "APPROVED", "budget.spent": 450})],
  dict(CLOSED, **{"discrepancy.ref": "ncr-1", "charges.kind": "STORAGE"}),
  [("vendor-a", "damage and shortage at receipt"), (SSV, "supplies requisition")]),
 (S_OUT_DG, None, None, SI, _s3,
  [(4, {"pack.no": 1, "pack.by": "c1"}), (5, {"inspect.by": "c2", "inspect.packNo": 1}), (8, {"pickup.proxyId": "d1"})],
  dict(CLOSED, **{"dispatch.done": True, "dispatch.driver": "d1", "booking.carrier": "island-freight"}),
  [("island-freight", "collection booking and DG instructions")]),
 (S_QUAR, None, None, SI, timed([OPEN_(), INSP("DG_MISMATCH", un="un1978"), ESC(), DEC("QUARANTINE"), VENDOR(), CLOSE("QUARANTINED")]),
  [(2, {"critical.escalatedNo": 1}), (3, {"critical.decision": "QUARANTINE"})], dict(CLOSED, **{"case.outcome": "QUARANTINED"}),
  [(SSV, "DG mismatch: UN number or class differs from the safety data"), ("vendor-a", "damage and shortage at receipt")]),
 (S_REWORK, None, None, SI, _s5, [(4, {"inspect.finding": "DG_MISMATCH"}), (6, {"critical.decision": "REWORK"}), (7, {"pack.no": 2}),
                                  (8, {"inspect.finding": "MATCH", "inspect.packNo": 2})],
  dict(CLOSED, **{"dispatch.done": True}), []),
 (S_HELD, None, None, SI, timed([OPEN_(), INSP("DG_MISMATCH", cls="2.1"), ESC(), CLOSE("HELD")]), [(2, {"critical.escalatedNo": 1})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (S_EMERG, None, None, SI, [CALL("c2"), CALL("c3"), ALLCLR(), OPEN_(), CLOSE("CANCELLED")],
  [(1, {"emergency.calls": 2, "emergency.callLog.callers": ["c2", "c3"]}), (2, {"emergency.active": False})],
  dict(CLOSED, **{"case.outcome": "CANCELLED"}), [("emergency services", "forklift collision at the dock, worker injured")]),
 (S_HAZ, None, None, SGEN, timed([OPEN_(), INSP(un="none", cls="none"), HAZ("c2"), SAFE(), DELIV(loc="bay-2"), CLOSE()]),
  [(2, {"hazard.open": True}), (3, {"hazard.open": False, "hazard.safeNo": 1})], dict(CLOSED, **{"delivery.done": True}),
  [(SSV, "leaking cylinder at bay 3, work stopped")]),
 (S_RDG, None, None, SI, timed([OPEN_(by="c2"), RDG("c2"), RDGc(), HAND("c1", "s2"), INSP(), DELIV(), CLOSE()]),
  [(1, {"refusal.DG.standing": True, "refusal.DG.by": ["c2"]}), (2, {"refusal.DG.standing": False}), (3, {"case.owner": "c1"})],
  dict(CLOSED, **{"delivery.by": "c1"}), []),
 (S_RH, None, None, SI, timed([OPEN_(), INSP(), RH("c2"), CLOSE("HELD")]), [(2, {"refusal.HANDLING.standing": True})],
  dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (S_LAPSE, None, None, SI, _s11,
  [(5, {"training.lapsed": ["c1"], "lapse.no": 1}), (6, {"lapse.action": "REASSIGNED"}), (9, {"pack.by": "c4", "pack.no": 2}),
   (10, {"inspect.packNo": 2})], dict(CLOSED, **{"dispatch.by": "c4"}), [(SSV, "DG training lapsed")]),
 (S_ABS, None, None, SGEN, timed([OPEN_(), ABS("c2"), INSP(un="none", cls="none", by="c2"), REC("c2"), HAND("c3", "s1"), DELIV("c3", "bay-2"),
                                  CLOSE(by="c3")]),
  [(1, {"staff.absent": ["c1"]}), (3, {"record.weightKg": 520}), (4, {"case.owner": "c3"})], dict(CLOSED, **{"case.closedBy": "c3"}),
  [(SSV, "case owner absent")]),
 (S_REQ, None, None, SGEN, timed([OPEN_(), REQ("stretch-wrap", 90), DECL(), REQ("label-2.2", 40), APPR("s2"), CLOSE("CANCELLED")]),
  [(2, {"req.declinedItems": ["stretch-wrap"]}), (4, {"req.status": "APPROVED", "budget.spent": 340})], dict(CLOSED, **{"req.no": 2}), []),
 (S_LHOLD, None, None, SI, timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), LAPSE("c1", "c2"), LDEC("HOLD"), CLOSE("HELD")]),
  [(4, {"lapse.action": "HOLD"})], dict(CLOSED, **{"case.outcome": "HELD"}), []),
 (S_OUT_GEN, None, None, SGEN, timed([OPEN_("OUTBOUND", "c3"), PLAN("c3", "caribe-haulage"), DOCS("c3", "none", "none"), PACK("c3", "none", "none"),
                                      INSP(by="c1", un="none", cls="none"), BOOK("c3", "caribe-haulage"), DRIVER("c1", "d2"), DISP("c3"), CLOSE(by="c3")]),
  [(3, {"pack.by": "c3"})], dict(CLOSED, **{"dispatch.done": True, "dispatch.driver": "d2"}), []),
 (S_EM_OFF, None, None, init_of(SI, staff__absent=["c9"]), timed([OPEN_(), CALL("c9"), CLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1, "emergency.callLog.callers": ["c9"]})], dict(CLOSED, **{"emergency.active": True}),
  [("emergency services", "forklift collision at the dock, worker injured")]),
]
_s19 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP("DISCREPANCY", by="c2", qty=38), PACK(), INSP(by="c2"), BOOK(), DRIVER(),
              DISP(), CLOSE()])
SRS["scenarios"].append(("S19-outbound-count-discrepancy-repacked-rechecked-dispatched", None, None, SI, _s19,
                         [(4, {"inspect.finding": "DISCREPANCY"}), (5, {"pack.no": 2}), (6, {"inspect.finding": "MATCH", "inspect.packNo": 2})],
                         dict(CLOSED, **{"dispatch.done": True}), []))
_s20 = timed([OPEN_(), INSP("DISCREPANCY", dmg=True), VENDOR(), CLOSE("HELD")])
SRS["scenarios"].append(("S20-inbound-DG-damaged-package-held-vendor-contacted", None, None, SI, _s20, [(1, {"inspect.damaged": True})],
                         dict(CLOSED, **{"case.outcome": "HELD", "discrepancy.ref": "ncr-1"}), [("vendor-a", "damage and shortage at receipt")]))
# the DG docs in S11 are redone by c4 after c1's lapse: the S11 DOCS by c4 needs docs.by lapsed (allowed); S3 note: the driver is checked by c2.

# ---- SR negatives ----
SRS["negatives"] = []
sneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(SRS, nid, base, k, mut, cls, forbid)
sk = lambda sid, op, n=0: k_of(SRS, sid, op, n)
# set-up typed and bounded, workflow state refused (rule: set-up)
for nid, init in [("qty-as-text", {"ship.qtyExpected": "40"}), ("qty-boolean", {"ship.qtyExpected": True}), ("qty-absurd", {"ship.qtyExpected": 1e15}),
                  ("max-charge-missing", {"rates.maxCharge": DROP}), ("budget-overspent", {"budget.spent": 2500}),
                  ("roster-as-text", {"staff.clerks": "c1 c2 c3"}), ("roster-of-numbers", {"staff.clerks": [1, 2]}), ("roster-empty", {"staff.clerks": []}),
                  ("dg-register-as-text", {"staff.dgTrained": "c1 c2"}), ("absent-list-as-text", {"staff.absent": "c9"}),
                  ("dg-carriers-as-text", {"carriers.dgApproved": "island-freight"}), ("drivers-as-dict", {"carriers.drivers": {"d1": True}}),
                  ("dg-stores-as-text", {"site.dgStores": "dg-cage-1"}), ("catalog-as-text", {"catalog.supplyItems": "un-box-4g"}),
                  ("case-id-empty", {"case.id": ""}), ("kind-unknown", {"ship.kind": "HAZ"}), ("dg-without-un-number", {"item.unNumber": "none"}),
                  ("lapsed-list-as-text", {"training.lapsed": "c1"}), ("declined-items-as-text", {"req.declinedItems": "stretch-wrap"}),
                  ("inspection-carried-in", {"inspect.finding": "MATCH"}), ("dg-decision-carried-in", {"critical.decidedNo": 1, "critical.decision": "REWORK"}),
                  ("driver-check-carried-in", {"pickup.proxyId": "d1", "pickup.ref": "pu-55"}), ("dispatch-carried-in", {"dispatch.done": True}),
                  ("lapse-decision-carried-in", {"lapse.no": 1, "lapse.decidedNo": 1, "lapse.action": "REASSIGNED"}),
                  ("emergency-active-without-call", {"emergency.active": True}), ("hazard-open-without-report", {"hazard.open": True}),
                  ("refusal-standing-without-number", {"refusal.DG.standing": True}), ("refusers-as-text", {"refusal.DG.by": "c2", "refusal.DG.no": 1}),
                  ("owner-carried-in-handovers", {"case.handovers": ["c3"]})]:
    sneg(f"N-SR-SR01-setup-{nid}", S_OUT_DG, 0, {"init": init}, "GUARD")
sneg("N-SR-SR01-opened-by-unrostered-clerk", S_OUT_DG, 0, {"by": "c9"}, "GUARD")
sneg("N-SR-SR01-opened-by-absent-clerk", S_OUT_DG, 0, {"init": {"staff.absent": ["c1"]}}, "GUARD")
sneg("N-SR-SR01-opened-by-supervisor", S_OUT_DG, 0, {"by": "s1"}, "ACTOR")
# AG-D103R7:OP04 / book-carrier: untrained or lapsed clerk on DG steps
k3 = lambda op, n=0: sk(S_OUT_DG, op, n)
sneg("N-SR-SR15-untrained-clerk-dispatches-DG (AG-D103R7:OP04)", S_OUT_DG, k3("SR15"), {"insert": HAND("c3", "s1"), "by": "c3"}, "GUARD")
sneg("N-SR-SR15-dispatch-by-cover-who-is-untrained (AG-D103R7:OP04)", S_OUT_DG, k3("SR15"), {"insert": ABS("c4"), "by": "c3"}, "GUARD")
sneg("N-SR-SR13-untrained-clerk-books-DG-carrier (AG-D103R7:book-carrier)", S_OUT_DG, k3("SR13"), {"insert": HAND("c3", "s1"), "by": "c3"}, "GUARD")
sneg("N-SR-SR13-booking-message-to-another-carrier", S_OUT_DG, k3("SR13"), {"event": BOOK(to="caribe-haulage")}, "COMM")
sneg("N-SR-SR09-untrained-clerk-plans-DG-route", S_OUT_DG, k3("SR09"), {"init": {"staff.dgTrained": ["c2", "s1"]}}, "GUARD")
sneg("N-SR-SR09-DG-by-carrier-not-DG-approved", S_OUT_DG, k3("SR09"), {"params": {"carrier": "caribe-haulage"}}, "GUARD")
sneg("N-SR-SR09-carrier-not-on-vendor-list", S_OUT_GEN, sk(S_OUT_GEN, "SR09"), {"params": {"carrier": "cheap-trucks"}}, "GUARD")
sneg("N-SR-SR11-untrained-clerk-signs-DG-declaration", S_OUT_DG, k3("SR11"), {"insert": HAND("c3", "s1"), "by": "c3",
     "att": {"shipper_declaration": {"by": "c3"}}}, "GUARD")
sneg("N-SR-SR11-declaration-wrong-UN-number", S_OUT_DG, k3("SR11"), {"params": {"un": "un1978"}}, "GUARD")
sneg("N-SR-SR11-declaration-unsigned", S_OUT_DG, k3("SR11"), {"att": {"shipper_declaration": None}}, "ATTEST")
sneg("N-SR-SR11-second-declaration-without-lapse", S_OUT_DG, k3("SR12"), {"event": DOCS()}, "GUARD")
sneg("N-SR-SR12-untrained-clerk-packs-DG (AG-D103R7:OP04)", S_OUT_DG, k3("SR12"), {"insert": HAND("c3", "s1"), "by": "c3",
     "att": {"packing_record": {"by": "c3"}}}, "GUARD")
sneg("N-SR-SR12-marks-differ-from-declaration", S_OUT_DG, k3("SR12"), {"params": {"markedCls": "2.1"}}, "GUARD")
sneg("N-SR-SR12-packing-record-unsigned", S_OUT_DG, k3("SR12"), {"att": {"packing_record": None}}, "ATTEST")
sneg("N-SR-SR12-repack-without-rework-decision", S_OUT_DG, k3("SR02"), {"event": PACK()}, "GUARD")
sneg("N-SR-SR12-pack-during-active-emergency", S_OUT_DG, k3("SR12"), {"insert": CALL("c3")}, "GUARD")
sneg("N-SR-SR12-pack-while-hazard-open", S_OUT_DG, k3("SR12"), {"insert": HAZ("c2")}, "GUARD")
sneg("N-SR-SR12-pack-while-DG-refusal-standing", S_OUT_DG, k3("SR12"), {"insert": RDG("c2")}, "GUARD")
sneg("N-SR-SR12-pack-while-handling-refusal-standing", S_OUT_DG, k3("SR12"), {"insert": RH("c2")}, "GUARD")
sneg("N-SR-SR02-refuser-inspects-DG-after-review", S_RDG, sk(S_RDG, "SR37"), {"event": INSP(by="c2")}, "GUARD")
# separation: checker is not the packer; dispatcher is not the checker
sneg("N-SR-SR02-packer-checks-own-pack", S_OUT_DG, k3("SR02"), {"by": "c1"}, "GUARD")
sneg("N-SR-SR02-check-before-packing", S_OUT_DG, k3("SR12"), {"event": INSP(by="c2")}, "GUARD")
sneg("N-SR-SR15-checker-dispatches", S_OUT_DG, k3("SR15"), {"insert": ABS("c3"), "by": "c2"}, "GUARD")
sneg("N-SR-SR02-finding-match-on-mismatched-class", S_OUT_DG, k3("SR02"), {"params": {"cls": "2.1"}}, "GUARD")
sneg("N-SR-SR02-finding-mismatch-on-matching-marks", S_OUT_DG, k3("SR02"), {"params": {"finding": "DG_MISMATCH"}}, "GUARD")
sneg("N-SR-SR02-finding-match-on-short-count", S_IN_DG, sk(S_IN_DG, "SR02"), {"params": {"finding": "MATCH"}}, "GUARD")
sneg("N-SR-SR02-undeclared-DG-marks-on-general-recorded-match", S_IN_GEN, sk(S_IN_GEN, "SR02"), {"params": {"un": "un1978"}}, "GUARD")
sneg("N-SR-SR02-untrained-clerk-inspects-DG", S_IN_DG, sk(S_IN_DG, "SR02"), {"by": "c3"}, "GUARD")
sneg("N-SR-SR02-second-inspection-after-match", S_IN_GEN, sk(S_IN_GEN, "SR03"), {"event": INSP(un="none", cls="none", by="c2")}, "GUARD")
# critical value: DG mismatch owed until escalated and decided
kq = lambda op, n=0: sk(S_QUAR, op, n)
sneg("N-SR-SR02-new-inspection-hides-unescalated-mismatch", S_QUAR, kq("SR26"), {"event": INSP(by="c2")}, "GUARD")
sneg("N-SR-SR02-reinspect-after-escalation-before-decision", S_QUAR, kq("SR27"), {"event": INSP(by="c2")}, "GUARD")
sneg("N-SR-SR02-reinspect-after-quarantine (laundering)", S_QUAR, kq("SR04"), {"event": INSP(by="c2")}, "GUARD")
sneg("N-SR-SR30-close-with-unescalated-DG-mismatch", S_QUAR, kq("SR26"), {"event": CLOSE("HELD")}, "GUARD")
sneg("N-SR-SR30-completed-with-undecided-mismatch", S_HELD, sk(S_HELD, "SR30"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
sneg("N-SR-SR30-quarantined-without-decision", S_HELD, sk(S_HELD, "SR30"), {"params": {"outcome": "QUARANTINED"}}, "GUARD")
sneg("N-SR-SR05-deliver-DG-mismatch-goods", S_QUAR, kq("SR27"), {"event": DELIV()}, "GUARD")
sneg("N-SR-SR26-escalate-a-match", S_IN_DG, sk(S_IN_DG, "SR03"), {"event": ESC()}, "GUARD")
sneg("N-SR-SR26-escalate-same-inspection-twice", S_QUAR, kq("SR27"), {"event": ESC("c2")}, "GUARD")
sneg("N-SR-SR26-silent-escalation", S_QUAR, kq("SR26"), {"event": E("SR26", None, None, None, "c1")}, "COMM")
sneg("N-SR-SR27-decision-before-escalation", S_QUAR, kq("SR26"), {"event": DEC("QUARANTINE")}, "GUARD")
sneg("N-SR-SR27-decision-by-clerk", S_QUAR, kq("SR27"), {"by": "c1"}, "ACTOR")
sneg("N-SR-SR27-second-decision-on-same-report (laundering)", S_QUAR, kq("SR04"), {"event": DEC("REWORK", "s2")}, "GUARD")
sneg("N-SR-SR27-unsigned-decision", S_QUAR, kq("SR27"), {"att": {"dg_decision": None}}, "ATTEST")
sneg("N-SR-SR27-decision-signature-bound-to-another-inspection", S_QUAR, kq("SR27"),
     {"att": {"dg_decision": {"bind": {"case.id": "sh-2001", "inspect.no": 7}}}}, "ATTEST")
sneg("N-SR-SR27-decision-by-absent-supervisor", S_QUAR, kq("SR27"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
ks5 = lambda op, n=0: sk(S_REWORK, op, n)
sneg("N-SR-SR15-dispatch-on-mismatch-before-rework", S_REWORK, ks5("SR26"), {"event": DISP()}, "GUARD")
sneg("N-SR-SR15-dispatch-after-repack-before-recheck", S_REWORK, ks5("SR02", 1), {"event": DISP()}, "GUARD")
sneg("N-SR-SR12-second-repack-on-one-rework", S_REWORK, ks5("SR02", 1), {"event": PACK()}, "GUARD")
# training lapse (critical value) and its decision
kl = lambda op, n=0: sk(S_LAPSE, op, n)
sneg("N-SR-SR15-dispatch-of-pack-by-lapsed-clerk", S_LAPSE, kl("SR11", 1), {"event": DISP("c4")}, "GUARD")
sneg("N-SR-SR12-lapsed-clerk-repacks", S_LAPSE, kl("SR37"), {"event": PACK("c1")}, "GUARD")
sneg("N-SR-SR15-dispatch-with-lapse-undecided", S_LAPSE, kl("SR29"), {"event": DISP("c4")}, "GUARD")
sneg("N-SR-SR28-staff-id-not-staff", S_LAPSE, kl("SR28"), {"params": {"staffId": "x77"}}, "GUARD")
sneg("N-SR-SR28-same-person-reported-twice", S_LAPSE, kl("SR29"), {"event": LAPSE("c1", "c4")}, "GUARD")
sneg("N-SR-SR28-silent-report", S_LAPSE, kl("SR28"), {"event": E("SR28", {"staffId": "c1"}, None, None, "c2")}, "COMM")
sneg("N-SR-SR29-supervisor-decides-own-lapse", S_LAPSE, kl("SR28"), {"event": LAPSE("s1", "c2"), "before": {}}, None, None)
sneg("N-SR-SR29-unsigned-lapse-decision", S_LAPSE, kl("SR29"), {"att": {"lapse_decision": None}}, "ATTEST")
_s18 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), LAPSE("c1", "c2"), LDEC("HOLD"), LAPSE("c2", "c4")])
SRS["scenarios"].append(("S18-held-then-second-lapse-reported", None, None, SI, _s18, [(4, {"lapse.action": "HOLD"})], {"lapse.no": 2},
                         [(SSV, "DG training lapsed")]))
sneg("N-SR-SR29-hold-laundered-to-reassigned-on-a-new-lapse", "S18-held-then-second-lapse-reported", len(_s18), {"event": LDEC("REASSIGNED", "s2")}, "GUARD")
sneg("N-SR-SR29-same-lapse-decided-twice", S_LHOLD, sk(S_LHOLD, "SR30"), {"event": LDEC("HOLD", "s2")}, "GUARD")
sneg("N-SR-SR30-cancelled-with-lapse-undecided", S_LHOLD, sk(S_LHOLD, "SR29"), {"event": CLOSE("CANCELLED")}, "GUARD")
# driver (proxy identity)
kd = k3("SR14")
sneg("N-SR-SR14-driver-checks-own-authority", S_OUT_DG, kd, {"params": {"proxyId": "c2"}}, "GUARD")
sneg("N-SR-SR14-driver-is-staff", S_OUT_DG, kd, {"params": {"proxyId": "c9"}, "init": {"carriers.drivers": ["d1", "d2", "c9"]}}, "GUARD")
sneg("N-SR-SR14-driver-not-on-carrier-list", S_OUT_DG, kd, {"params": {"proxyId": "x5"}}, "GUARD")
sneg("N-SR-SR14-pickup-reference-differs", S_OUT_DG, kd, {"params": {"pickupRef": "pu-99"}}, "GUARD")
sneg("N-SR-SR14-check-before-booking", S_OUT_DG, k3("SR13"), {"event": DRIVER()}, "GUARD")
sneg("N-SR-SR15-receipt-signed-by-unchecked-driver", S_OUT_DG, k3("SR15"), {"att": {"driver_receipt": {"by": "d2"}}}, "ATTEST")
sneg("N-SR-SR15-dispatch-without-driver-check", S_OUT_DG, kd, {"event": DISP()}, "GUARD")
sneg("N-SR-SR15-receipt-bound-to-another-pickup", S_OUT_DG, k3("SR15"),
     {"att": {"driver_receipt": {"bind": {"case.id": "sh-2001", "ship.id": "shp-77", "pickup.ref": "pu-99", "pickup.proxyId": "d1"}}}}, "ATTEST")
sneg("N-SR-SR15-dispatch-during-active-emergency", S_OUT_DG, k3("SR15"), {"insert": CALL("c3")}, "GUARD")
sneg("N-SR-SR15-dispatch-while-DG-refusal-standing", S_OUT_DG, k3("SR15"), {"insert": RDG("c3")}, "GUARD")
sneg("N-SR-SR15-dispatch-twice", S_OUT_DG, k3("SR30"), {"event": DISP()}, "REPEAT")
# money and requisitions (declines remembered by catalogue id)
sneg("N-SR-SR06-declined-item-asked-again", S_REQ, sk(S_REQ, "SR06", 1), {"params": {"itemId": "stretch-wrap"}}, "GUARD")
sneg("N-SR-SR06-item-not-in-catalogue", S_REQ, sk(S_REQ, "SR06"), {"params": {"itemId": "stretch-wrap-xl"}}, "GUARD")
sneg("N-SR-SR06-item-id-not-canonical (r4 D15)", S_REQ, sk(S_REQ, "SR06"), {"params": {"itemId": "stretch wrap"}}, "PARAM")
sneg("N-SR-SR06-second-open-requisition", S_REQ, sk(S_REQ, "SR08"), {"event": REQ("label-2.2", 40, "c2")}, "GUARD")
sneg("N-SR-SR06-silent-requisition", S_REQ, sk(S_REQ, "SR06"), {"event": E("SR06", {"itemId": "stretch-wrap", "amount": 90}, None, None, "c1")}, "COMM")
sneg("N-SR-SR07-over-remaining-budget", S_IN_DG, sk(S_IN_DG, "SR07"), {"init": {"budget.spent": 1900}}, "GUARD")
sneg("N-SR-SR07-approved-by-clerk", S_IN_DG, sk(S_IN_DG, "SR07"), {"by": "c2"}, "ACTOR")
sneg("N-SR-SR08-decline-by-absent-supervisor", S_REQ, sk(S_REQ, "SR08"), {"init": {"staff.absent": ["s1"]}}, "GUARD")
sneg("N-SR-SR10-charge-above-price-list", S_OUT_DG, k3("SR10"), {"params": {"charge": 901}}, "GUARD")
sneg("N-SR-SR10-shipping-charge-on-inbound", S_IN_DG, sk(S_IN_DG, "SR10"), {"params": {"kind": "SHIPPING"}}, "GUARD")
# delivery and routing
kdl = sk(S_IN_DG, "SR05")
sneg("N-SR-SR05-DG-to-ordinary-bay", S_IN_DG, kdl, {"params": {"location": "bay-2"}}, "GUARD")
sneg("N-SR-SR05-to-unknown-department", S_IN_DG, kdl, {"params": {"dept": "canteen"}}, "GUARD")
sneg("N-SR-SR05-damaged-DG-package-routed", "S20-inbound-DG-damaged-package-held-vendor-contacted", 3, {"event": DELIV()}, "GUARD")
sneg("N-SR-SR12-second-repack-on-one-discrepancy", "S19-outbound-count-discrepancy-repacked-rechecked-dispatched", 6, {"event": PACK()}, "GUARD")
sneg("N-SR-SR15-dispatch-on-discrepancy", "S19-outbound-count-discrepancy-repacked-rechecked-dispatched", 5, {"event": DISP()}, "GUARD")
sneg("N-SR-SR05-untrained-clerk-moves-DG (AG-D103R7:OP04)", S_IN_DG, kdl, {"insert": ABS("c2"), "by": "c3", "att": {"move_log": {"by": "c3"}}}, "GUARD")
sneg("N-SR-SR05-unsigned-move-log", S_IN_DG, kdl, {"att": {"move_log": None}}, "ATTEST")
sneg("N-SR-SR05-deliver-outbound-goods", S_OUT_DG, k3("SR15"), {"event": DELIV()}, "GUARD")
sneg("N-SR-SR05-by-unassigned-colleague", S_IN_DG, kdl, {"by": "c2", "att": {"move_log": {"by": "c2"}}}, "GUARD")
sneg("N-SR-SR05-by-absent-owner", S_IN_DG, kdl, {"insert": ABS("c2")}, "GUARD")
sneg("N-SR-SR03-record-before-inspection", S_IN_GEN, 1, {"event": REC()}, "GUARD")
sneg("N-SR-SR04-vendor-contact-without-discrepancy", S_IN_GEN, sk(S_IN_GEN, "SR03"), {"event": VENDOR()}, "GUARD")
sneg("N-SR-SR04-message-to-another-vendor", S_IN_DG, sk(S_IN_DG, "SR04"), {"event": E("SR04", {"ref": "ncr-1"}, None, ("vendor-b", "shortage"), "c1")}, "COMM")
# emergency (role-only) and any-time steps
kc = sk(S_EMERG, "SR20")
sneg("N-SR-SR20-by-supervisor", S_EMERG, kc, {"by": "s1"}, "ACTOR")
sneg("N-SR-SR20-by-driver", S_EMERG, kc, {"by": "d1"}, "ACTOR")
sneg("N-SR-SR20-silent", S_EMERG, kc, {"event": E("SR20", None, None, None, "c2")}, "COMM")
sneg("N-SR-SR20-to-a-stranger", S_EMERG, kc, {"event": E("SR20", None, None, ("a neighbour", "help"), "c2")}, "COMM")
sneg("N-SR-SR20-after-close", S_EMERG, sk(S_EMERG, "SR30") + 1, {"event": CALL("c2")}, "PRE", [{"path": "emergency.calls", "value": 3}])
sneg("N-SR-SR21-all-clear-by-clerk", S_EMERG, sk(S_EMERG, "SR21"), {"by": "c1"}, "ACTOR")
sneg("N-SR-SR21-all-clear-unsigned", S_EMERG, sk(S_EMERG, "SR21"), {"att": {"all_clear": None}}, "ATTEST")
sneg("N-SR-SR21-all-clear-signature-from-first-call-reused", S_EMERG, sk(S_EMERG, "SR21"),
     {"att": {"all_clear": {"bind": {"case.id": "sh-2001", "emergency.calls": 1}}}}, "ATTEST")
sneg("N-SR-SR21-all-clear-without-emergency", S_IN_GEN, 1, {"event": ALLCLR()}, "GUARD")
kh = sk(S_HAZ, "SR23")
sneg("N-SR-SR05-deliver-while-hazard-open", S_HAZ, kh, {"event": DELIV(loc="bay-2")}, "GUARD")
sneg("N-SR-SR23-made-safe-by-clerk", S_HAZ, kh, {"by": "c1"}, "ACTOR")
sneg("N-SR-SR23-made-safe-unsigned", S_HAZ, kh, {"att": {"made_safe": None}}, "ATTEST")
sneg("N-SR-SR23-made-safe-by-absent-supervisor", S_HAZ, kh, {"init": {"staff.absent": ["s1"]}}, "GUARD")
sneg("N-SR-SR22-silent-stop-work", S_HAZ, sk(S_HAZ, "SR22"), {"event": E("SR22", None, None, None, "c2")}, "COMM")
sneg("N-SR-SR22-by-absent-clerk", S_HAZ, sk(S_HAZ, "SR22"), {"init": {"staff.absent": ["c2"]}}, "GUARD")
sneg("N-SR-SR22-after-close", S_HAZ, sk(S_HAZ, "SR30") + 1, {"event": HAZ("c2")}, "PRE")
kr = sk(S_RDG, "SR24")
sneg("N-SR-SR24-same-worker-refuses-twice", S_RDG, kr + 1, {"event": RDG("c2")}, "GUARD")
sneg("N-SR-SR24-by-absent-clerk", S_RDG, kr, {"by": "c3", "init": {"staff.absent": ["c3"]}}, "GUARD")
sneg("N-SR-SR24-after-close", S_RH, sk(S_RH, "SR30") + 1, {"event": RDG("c2")}, "PRE")
sneg("N-SR-SR24c-review-by-clerk", S_RDG, kr + 1, {"by": "c1"}, "ACTOR")
sneg("N-SR-SR24c-review-unsigned", S_RDG, kr + 1, {"att": {"refusal_review": None}}, "ATTEST")
sneg("N-SR-SR24c-review-signature-of-another-refusal", S_RDG, kr + 1, {"att": {"refusal_review": {"bind": {"case.id": "sh-2001", "refusal.DG.no": 2}}}}, "ATTEST")
sneg("N-SR-SR24c-review-with-nothing-refused", S_IN_GEN, 1, {"event": RDGc()}, "GUARD")
sneg("N-SR-SR25c-review-with-nothing-refused", S_IN_GEN, 1, {"event": RHc()}, "GUARD")
sneg("N-SR-SR25-same-worker-refuses-twice", S_RH, sk(S_RH, "SR25") + 1, {"event": RH("c2")}, "GUARD")
sneg("N-SR-SR05-deliver-while-handling-refusal-standing", S_RH, sk(S_RH, "SR30"), {"event": DELIV()}, "GUARD")
sneg("N-SR-SR30-completed-while-nothing-delivered", S_RH, sk(S_RH, "SR30"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
# owner absence, hand-over, closure
ka = sk(S_ABS, "SR36")
sneg("N-SR-SR36-owner-reports-self-absent", S_ABS, ka, {"by": "c1"}, "GUARD")
sneg("N-SR-SR36-silent-absence-report", S_ABS, ka, {"event": E("SR36", None, None, None, "c2")}, "COMM")
sneg("N-SR-SR36-reported-twice", S_ABS, ka + 1, {"event": ABS("c3")}, "GUARD")
sneg("N-SR-SR02-absent-owner-acts-after-report", S_ABS, ka + 1, {"by": "c1"}, "GUARD")
kH = sk(S_ABS, "SR37")
sneg("N-SR-SR37-handover-to-absent-clerk", S_ABS, kH, {"params": {"to": "c1"}}, "GUARD")
sneg("N-SR-SR37-handover-to-unrostered-person", S_ABS, kH, {"params": {"to": "c9"}}, "GUARD")
sneg("N-SR-SR37-handover-by-clerk", S_ABS, kH, {"by": "c2"}, "ACTOR")
sneg("N-SR-SR37-handover-to-current-owner", S_RDG, sk(S_RDG, "SR37"), {"params": {"to": "c2"}}, "GUARD")
sneg("N-SR-SR05-old-owner-after-handover", S_ABS, kH + 1, {"by": "c2", "att": {"move_log": {"by": "c2"}}}, "GUARD")
sneg("N-SR-SR30-close-by-unassigned-colleague", S_IN_GEN, sk(S_IN_GEN, "SR30"), {"by": "c2"}, "GUARD")
sneg("N-SR-SR30-cancelled-after-inspection", S_IN_GEN, sk(S_IN_GEN, "SR30"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
sneg("N-SR-SR30-completed-before-delivery", S_IN_GEN, sk(S_IN_GEN, "SR05"), {"event": CLOSE()}, "GUARD")
for op_, ev in (("SR02", INSP(by="c2")), ("SR05", DELIV()), ("SR06", REQ()), ("SR12", PACK()), ("SR28", LAPSE()), ("SR36", ABS()),
                ("SR37", HAND("c2")), ("SR26", ESC())):
    sneg(f"N-SR-{op_}-after-close", S_EMERG, sk(S_EMERG, "SR30") + 1, {"event": ev}, "PRE")
# the self-decided lapse: built directly (lapse of s1 reported; s1 may not decide it)
SRS["negatives"] = [n for n in SRS["negatives"] if n[0] != "N-SR-SR29-supervisor-decides-own-lapse"]
_sl = timed([OPEN_("OUTBOUND"), PLAN(), LAPSE("s1", "c2")])
SRS["scenarios"].append(("S17-supervisor-lapse-reported", None, None, SI, _sl, [(2, {"lapse.staffId": "s1"})], {"lapse.no": 1}, [(SSV, "DG training lapsed")]))
sneg("N-SR-SR29-supervisor-decides-own-lapse", "S17-supervisor-lapse-reported", len(_sl), {"event": LDEC("HOLD", "s1")}, "GUARD")

SRS["knownLimitations"] = [
 {"id": "KL-SR-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-5071.00 and the safety rules are modelled; segregation of hazard classes in storage, quantity limits per vehicle, placarding and emergency response information are added where review asks."},
 {"id": "KL-SR-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; the item's safety data (UN number, hazard class), the DG training register (staff.dgTrained), the attendance feed (staff.absent), carrier lists and the carriers' registered driver list (carriers.drivers, one list for all carriers: the booking's pickup reference ties the driver to the booking), the supply catalogue and the price list are trusted as the records of the systems they come from. Workflow facts this job produces are refused at case open (SR01) when carried in. Before SR01 checks the set-up, the any-time steps (SR20 emergency, SR22 stop-work, SR24/SR25 refusals) read only the role, the case status and, except the emergency call, the attendance feed."},
 {"id": "KL-SR-EMERGENCY", "severity": "minor", "description": "SR20 (call emergency services) is open to any shipping and receiving clerk, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops physical work (SR05, SR12, SR15) until a rostered supervisor gives a signed all-clear bound to the call count (SR21); supervisors and drivers use their own channels and are outside this record's call op."},
 {"id": "KL-SR-CRITICAL", "severity": "minor", "description": "A DG mismatch (the UN number or hazard class marked on a package differs from the item's safety data, SR02) stops onward handling: no delivery or dispatch on it, no new inspection and no closure until it is escalated (SR26, once per inspection number). A supervisor who did not inspect decides once per inspection number (SR27): REWORK allows one repack and a re-inspection, QUARANTINE ends handling (closes QUARANTINED). Undecided, the case closes only as HELD. The finding must agree with the observed values; a clerk who records false observed values is outside what the model can see."},
 {"id": "KL-SR-LAPSE", "severity": "minor", "description": "A lapsed DG training (SR28, reported by any rostered clerk to the supervisor) excludes that person from every DG step from then on and blocks dispatch of a pack, check or declaration they made until it is redone; the case cannot complete until a supervisor who is not the lapsed person decides (SR29: REASSIGNED, or HOLD which cannot be turned back in this case). Retraining is recorded on the training register, outside this record; a lapse the register shows at set-up simply keeps the person off staff.dgTrained."},
 {"id": "KL-SR-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SR36 (a present colleague reports the owner absent, message to the supervisor); an absent person cannot act. When the owner is absent any rostered present colleague may act for the case and a supervisor hands it over (SR37). Closing needs no supervisor. A false absence report hands the work to a colleague and the supervisor is told. Checks and driver checks may be done by any rostered present clerk; the packer never checks, the checker never dispatches."},
 {"id": "KL-SR-REFUSAL", "severity": "minor", "description": "A worker's refusal of unsafe work (SR24 dangerous goods, SR25 materials handling) stops that class for everyone until a supervisor reviews it (SR24c/SR25c, signed and bound to the refusal number); the refusing worker stays excluded from the class for the rest of the case. Each worker refuses a class once per case. A case with a standing refusal can still close as HELD or CANCELLED."},
 {"id": "KL-SR-MEMORY", "severity": "minor", "description": "A declined requisition is remembered by its supply-catalogue id (req.declinedItems, which may be carried in from earlier cases); the same item is not asked again in this case. One requisition is open at a time. Approval adds the amount to the budget spent; receiving and storing the supplies is part of SR07."},
 {"id": "KL-SR-LAW-1", "severity": "minor", "boundary": "LAW", "description": "Which dangerous-goods rules apply (UN Model Regulations, IMDG Code for sea, IATA DGR for air, US 49 CFR for road and rail, Trinidad and Tobago rules), what function-specific training is required and how often it must be renewed are set by law and carrier rules. KEY checks the training register entry, the item's UN number and class, the carrier's DG approval and the declaration signature; it does not judge the legal sufficiency of packaging, marking, labelling or documents (SR11, SR12)."},
 {"id": "KL-SR-LAW-2", "severity": "minor", "boundary": "LAW", "description": "The worker's right to refuse unsafe work and the employer's duty to investigate (Occupational Safety and Health Act 2004 of Trinidad and Tobago, US OSHA) are rules of law; SR24/SR25 record the refusal and stop the class, and the supervisor's review (SR24c/SR25c) stands for the investigation, whose legal adequacy KEY does not judge."},
]
SRS["lintWaivers"] = []
SRS["corpusWaivers"] = []

# ---- r2: AUDIT-A1-D116-r1 (43-5071.00) ----
def kl_add(spec, kid, text):
    k = next(x for x in spec["knownLimitations"] if x["id"] == kid)
    k["description"] = k["description"] + " " + text


# R6 two lapses reported, one decision by a supervisor who is not lapsed covers both; the lapsed supervisor decides nothing
_r6 = timed([OPEN_("OUTBOUND"), PLAN(), LAPSE("s1", "c2"), LAPSE("c4", "c2"), LDEC("REASSIGNED", "s2")])
SRS["scenarios"].append(("R6-two-lapses-reported-decided-by-the-supervisor-who-is-not-lapsed", None, None, SI, _r6,
                         [(3, {"lapse.no": 2, "training.lapsed": ["s1", "c4"]}), (4, {"lapse.decidedNo": 2, "lapse.decidedBy": "s2"})],
                         {"lapse.action": "REASSIGNED"}, [(SSV, "DG training lapsed")]))
sneg("N-R6-SR29-lapsed-supervisor-decides-after-second-report (A1-SR-AC02-04)", "R6-two-lapses-reported-decided-by-the-supervisor-who-is-not-lapsed", 4,
     {"by": "s1", "att": {"lapse_decision": {"by": "s1"}}}, "GUARD")
# R7 the DG mismatch decider is DG-trained and not lapsed; DG is not delivered on a lapsed inspector's check
sneg("N-R7-SR27-lapsed-supervisor-decides-DG-mismatch (A1-SR-AC08-03)", S_QUAR, kq("SR27"), {"insert": LAPSE("s1", "c2")}, "GUARD")
sneg("N-R7-SR27-untrained-supervisor-decides-DG-mismatch (A1-SR-AC08-04)", S_QUAR, kq("SR27"),
     {"init": {"staff.dgTrained": ["c1", "c2", "c4", "s2"]}}, "GUARD")
_r7 = timed([OPEN_(), INSP(), LAPSE("c1", "c2"), LDEC("REASSIGNED"), HAND("c2", "s1"), INSP(by="c2"), DELIV("c2"), CLOSE(by="c2")])
SRS["scenarios"].append(("R7-inspector-lapsed-reassigned-reinspected-then-delivered", None, None, SI, _r7,
                         [(1, {"inspect.by": "c1"}), (5, {"inspect.by": "c2", "inspect.no": 2})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.by": "c2"}), [(SSV, "DG training lapsed")]))
sneg("N-R7-SR05-deliver-DG-on-lapsed-inspectors-check (A1-SR-AC08-05)", "R7-inspector-lapsed-reassigned-reinspected-then-delivered", 5,
     {"event": DELIV("c2")}, "GUARD")
# R8 closure
kc8 = sk(S_IN_DG, "SR30")
sneg("N-R8-SR30-completed-with-active-emergency (A1-SR-AC06-17)", S_IN_DG, kc8, {"insert": CALL("c2")}, "GUARD")
sneg("N-R8-SR30-completed-with-open-stop-work (A1-SR-AC06-18)", S_IN_DG, kc8, {"insert": HAZ("c2")}, "GUARD")
sneg("N-R8-SR30-completed-with-standing-DG-refusal (A1-SR-AC06-19)", S_IN_DG, kc8, {"insert": RDG("c2")}, "GUARD")
sneg("N-R8-SR30-completed-with-standing-handling-refusal", S_IN_DG, kc8, {"insert": RH("c2")}, "GUARD")
_r8a = timed([OPEN_(), REQ("un-box-4g", 100), CLOSE("HELD")])
SRS["scenarios"].append(("R8-requisition-pending-no-decision-closed-held", None, None, SI, _r8a, [(1, {"req.status": "REQUESTED"})],
                         dict(CLOSED, **{"case.outcome": "HELD", "req.status": "REQUESTED"}), [(SSV, "supplies requisition")]))
sneg("N-R8-SR30-cancelled-with-pending-requisition (A1-SR-AC06-20)", "R8-requisition-pending-no-decision-closed-held", 2,
     {"params": {"outcome": "CANCELLED"}}, "GUARD")
_r8b = timed([OPEN_(), INSP(), DELIV(), LAPSE("c1", "c2"), LDEC("REASSIGNED"), INSP("DG_MISMATCH", by="c2", un="un1978"), ESC("c2"),
              DEC("QUARANTINE"), CLOSE("QUARANTINED")])
SRS["scenarios"].append(("R8-delivered-then-reinspection-mismatch-quarantined", None, None, SI, _r8b,
                         [(2, {"delivery.done": True}), (7, {"critical.decision": "QUARANTINE"})],
                         dict(CLOSED, **{"case.outcome": "QUARANTINED"}), []))
sneg("N-R8-SR30-completed-after-late-quarantine (A1-SR-AC06-22)", "R8-delivered-then-reinspection-mismatch-quarantined", 8,
     {"params": {"outcome": "COMPLETED"}}, "GUARD")
# R8 (A1-SR-AC01-08 gave the same events as A1-SR-AC06-17 with expect ACCEPT): after an emergency call the case still closes, as HELD
# without an all-clear or COMPLETED after it; the call itself is never refused
_r8c = timed([OPEN_(), INSP(), DELIV(), CALL("c1"), CLOSE("HELD")])
SRS["scenarios"].append(("R8-emergency-after-delivery-no-all-clear-closed-held", None, None, SI, _r8c, [(3, {"emergency.active": True, "emergency.calls": 1})],
                         dict(CLOSED, **{"case.outcome": "HELD", "emergency.active": True}),
                         [("emergency services", "forklift collision at the dock, worker injured")]))
_r8d = timed([OPEN_(), INSP(), DELIV(), CALL("c1"), ALLCLR("s1"), CLOSE()])
SRS["scenarios"].append(("R8-emergency-after-delivery-all-clear-then-completed", None, None, SI, _r8d, [(4, {"emergency.active": False})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("emergency services", "forklift collision at the dock, worker injured")]))
# R5 an inbound shipment that did not match completes only after the vendor was contacted
_r5 = timed([OPEN_(), INSP("DISCREPANCY", qty=30), DELIV(), VENDOR(), CLOSE()])
SRS["scenarios"].append(("R5-inbound-short-delivered-vendor-contacted-then-completed", None, None, SI, _r5, [(3, {"discrepancy.ref": "ncr-1"})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED"}), [("vendor-a", "damage and shortage at receipt")]))
sneg("N-R5-SR30-short-delivery-completed-nobody-told (A1-SR-AC06-21)", "R5-inbound-short-delivered-vendor-contacted-then-completed", 3,
     {"event": CLOSE()}, "GUARD")
# R9 a second requisition in the same case can be approved or declined; each requisition is decided once
_r9a = timed([OPEN_(), REQ("un-box-4g", 100), APPR("s1"), REQ("label-2.2", 50), APPR("s2"), CLOSE("CANCELLED")])
SRS["scenarios"].append(("R9-second-requisition-approved", None, None, SGEN, _r9a, [(2, {"budget.spent": 400}), (4, {"budget.spent": 450, "req.decidedBy": "s2"})],
                         dict(CLOSED, **{"req.status": "APPROVED", "req.no": 2}), []))
_r9b = timed([OPEN_(), REQ("un-box-4g", 100), DECL("s1"), REQ("label-2.2", 50), DECL("s2"), CLOSE("CANCELLED")])
SRS["scenarios"].append(("R9-second-requisition-declined", None, None, SGEN, _r9b, [(4, {"req.declinedItems": ["un-box-4g", "label-2.2"]})],
                         dict(CLOSED, **{"req.status": "DECLINED"}), []))
sneg("N-R9-SR07-same-requisition-approved-twice", "R9-second-requisition-approved", 3, {"event": APPR("s2")}, "PRE")
sneg("N-R9-SR08-approved-requisition-declined-afterwards", "R9-second-requisition-approved", 3, {"event": DECL("s2")}, "PRE")
sneg("N-R9-SR07-second-requisition-over-remaining-budget", "R9-second-requisition-approved", 4, {"init": {"budget.spent": 1880}}, "GUARD")
sneg("N-SR-SR01-setup-dg-with-class-none (A1-SR-AC11-16)", S_OUT_DG, 0, {"init": {"item.hazClass": "none"}}, "GUARD")

kl_add(SRS, "KL-SR-LAPSE", "r2: a supervisor who is on the lapsed list decides no lapse and no DG mismatch (SR29, SR27); one SR29 decision by a supervisor who is not lapsed covers every lapse reported up to its number, so with every supervisor lapsed the case closes only as HELD. The decider of a DG mismatch (SR27) must also be on the DG training register. Dangerous goods are not delivered (SR05) on the check of an inspector since reported lapsed: SR02 takes a new inspection first.")
kl_add(SRS, "KL-SR-CRITICAL", "r2: after a QUARANTINE decision the case never closes COMPLETED, also when goods were delivered before the mismatch was found (it closes QUARANTINED or HELD; recovering goods already delivered is outside this record).")
kl_add(SRS, "KL-SR-REFUSAL", "r2: COMPLETED is refused while a refusal of any class stands unreviewed, while an emergency is active (no all-clear) or while a stop-work hazard is open (SR30); HELD and CANCELLED stay open so a case never waits on an absent supervisor.")
kl_add(SRS, "KL-SR-MEMORY", "r2: each requisition is approved or declined once (SR07 / SR08 only while it is REQUESTED), and any number of requisitions may follow one another in a case; a case with a requisition still awaiting the supervisor closes only as HELD (SR30). An inbound shipment whose latest inspection is a discrepancy closes COMPLETED only after the vendor was contacted (SR04); the supervisor is not separately told of a shortage.")
kl_add(SRS, "KL-SR-EMERGENCY", "r2: an SR20 event that names no person (no event.by) is refused by the engine as ACTOR before the op's own rules are read (every human act names its person); KEY's call screen always carries the signed-in clerk.")


# ---- r3: AUDIT-A2-D116-r2 (43-5071.00) ----
VENDOR2 = lambda by="c1": E("SR04", {"ref": "ncr-2"}, None, ("vendor-a", "damage and shortage at receipt"), by)
# F1 the vendor contact answers one inspection number; COMPLETED is refused after a lapse decision HOLD
_f1a = timed([OPEN_(), INSP("DG_MISMATCH", un="un1978"), VENDOR(), ESC("c2"), DEC("REWORK"), INSP("DISCREPANCY", by="c2", qty=30), DELIV(),
              VENDOR2(), CLOSE()])
_F1A = "R3-1-mismatch-reworked-then-shortage-vendor-contacted-again-completed"
SRS["scenarios"].append((_F1A, None, None, SI, _f1a,
                         [(2, {"discrepancy.ref": "ncr-1", "discrepancy.inspectNo": 1}), (5, {"inspect.no": 2, "inspect.finding": "DISCREPANCY"}),
                          (7, {"discrepancy.ref": "ncr-2", "discrepancy.inspectNo": 2})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True}),
                         [("vendor-a", "damage and shortage at receipt"), (SSV, "DG mismatch: UN number or class differs from the safety data")]))
sneg("N-R3-1-SR30-completed-on-vendor-contact-about-an-earlier-inspection (A2-SR-AC06-01)", _F1A, 7, {"event": CLOSE()}, "GUARD")
sneg("N-R3-1-SR04-second-contact-about-the-same-inspection", _F1A, 3, {"event": VENDOR2()}, "GUARD")
_f1b = timed([OPEN_(), INSP(by="c2"), DELIV(), LAPSE("c2", "c4"), LDEC("HOLD"), CLOSE("HELD")])
_F1B = "R3-1-inbound-DG-delivered-then-inspector-lapse-held-closed-held"
SRS["scenarios"].append((_F1B, None, None, SI, _f1b, [(2, {"delivery.done": True}), (4, {"lapse.action": "HOLD"})],
                         dict(CLOSED, **{"case.outcome": "HELD"}), [(SSV, "DG training lapsed")]))
sneg("N-R3-1-SR30-completed-after-lapse-hold-inbound (A2-SR-AC06-02)", _F1B, 5, {"params": {"outcome": "COMPLETED"}}, "GUARD")
_f1c = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), BOOK(), DRIVER(), DISP(), LAPSE("c1", "c4"), LDEC("HOLD"), CLOSE("HELD")])
_F1C = "R3-1-outbound-DG-dispatched-then-packer-lapse-held-closed-held"
SRS["scenarios"].append((_F1C, None, None, SI, _f1c, [(7, {"dispatch.done": True}), (9, {"lapse.action": "HOLD"})],
                         dict(CLOSED, **{"case.outcome": "HELD"}), [(SSV, "DG training lapsed")]))
sneg("N-R3-1-SR30-completed-after-lapse-hold-outbound (A2-SR-AC06-03)", _F1C, 10, {"params": {"outcome": "COMPLETED"}}, "GUARD")
# F2 a DG training lapse is a DG matter: on a general shipment it re-opens no inspection and stops no dispatch; on a DG shipment a
# lapsed inspector's shortage is re-inspected only after the supervisor decided the lapse REASSIGNED
GINSP = lambda finding="MATCH", by="c1", qty=40: INSP(finding, by=by, un="none", cls="none", qty=qty)
_f2a = timed([OPEN_(), GINSP("DISCREPANCY", "c2", 30), LAPSE("c2", "c1"), LDEC("REASSIGNED"), VENDOR(), DELIV(loc="bay-2"), CLOSE()])
_F2A = "R3-2-general-inbound-short-lapse-report-changes-nothing-vendor-contacted-completed"
SRS["scenarios"].append((_F2A, None, None, SGEN, _f2a, [(1, {"inspect.finding": "DISCREPANCY", "inspect.by": "c2"}), (4, {"discrepancy.inspectNo": 1})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "inspect.no": 1, "inspect.finding": "DISCREPANCY"}),
                         [(SSV, "DG training lapsed"), ("vendor-a", "damage and shortage at receipt")]))
sneg("N-R3-2-SR02-general-shortage-reinspected-as-match-on-a-lapse-report (A2-SR-AC02-01)", _F2A, 3, {"event": GINSP("MATCH", "c1")}, "GUARD")
sneg("N-R3-2-SR02-general-shortage-reinspected-after-the-lapse-decision (A2-SR-AC02-02)", _F2A, 4, {"event": GINSP("MATCH", "c1")}, "GUARD")
_f2b = timed([OPEN_(), INSP("DISCREPANCY", by="c2", qty=30), LAPSE("c2", "c1"), LDEC("REASSIGNED"), VENDOR(),  # r7: contact first
              INSP("DISCREPANCY", by="c4", qty=30), VENDOR(ref="ncr-2"), DELIV(), CLOSE()])
_F2B = "R3-2-DG-inbound-short-inspector-lapsed-reassigned-reinspected-vendor-contacted-completed"
SRS["scenarios"].append((_F2B, None, None, SI, _f2b, [(3, {"lapse.action": "REASSIGNED"}), (4, {"discrepancy.inspectNo": 1}),
                                                     (5, {"inspect.no": 2, "inspect.by": "c4"}),
                                                     (6, {"discrepancy.inspectNo": 2, "discrepancy.log": [1, 2], "inspect.log": ["DISCREPANCY", "DISCREPANCY"]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED"}), [(SSV, "DG training lapsed"), ("vendor-a", "damage and shortage at receipt")]))
sneg("N-R3-2-SR02-DG-shortage-reinspected-on-an-undecided-lapse-report", _F2B, 3, {"event": INSP(by="c1")}, "GUARD")
_f2c = timed([OPEN_("OUTBOUND", "c3"), PLAN("c3", "caribe-haulage"), DOCS("c3", "none", "none"), PACK("c3", "none", "none"), GINSP("MATCH", "c1"),
              LAPSE("c3", "c1"), LAPSE("c1", "c2"), LDEC("REASSIGNED"), BOOK("c3", "caribe-haulage"), DRIVER("c1", "d2"), DISP("c3"), CLOSE(by="c3")])
_F2C = "R3-2-general-outbound-packer-and-checker-reported-lapsed-still-dispatched"
SRS["scenarios"].append((_F2C, None, None, init_of(SGEN, staff__dgTrained=["c1", "c2", "c3", "c4", "s1", "s2"]), _f2c, [(6, {"training.lapsed": ["c3", "c1"], "lapse.no": 2})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "dispatch.done": True, "pack.no": 1, "inspect.no": 1}),
                         [(SSV, "DG training lapsed")]))
# F3 the supervisor who lifts a DG refusal is on the DG training register and not reported lapsed
_f3a = timed([OPEN_(by="c2"), RDG("c2"), LAPSE("s1", "c1"), RDGc("s2"), LDEC("REASSIGNED", "s2"), HAND("c1", "s2"), INSP(), DELIV(), CLOSE()])
_F3A = "R3-3-DG-refusal-reviewed-by-the-trained-supervisor-after-the-other-was-reported-lapsed"
SRS["scenarios"].append((_F3A, None, None, SI, _f3a, [(1, {"refusal.DG.standing": True}), (3, {"refusal.DG.standing": False, "refusal.DG.reviewNo": 1})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.by": "c1"}), [(SSV, "DG training lapsed")]))
sneg("N-R3-3-SR24c-DG-refusal-lifted-by-lapsed-supervisor (A2-SR-AC07-04)", _F3A, 3, {"by": "s1", "att": {"refusal_review": {"by": "s1"}}}, "GUARD")
sneg("N-R3-3-SR24c-DG-refusal-lifted-by-untrained-supervisor (A2-SR-AC07-05)", S_RDG, kr + 1,
     {"by": "s2", "att": {"refusal_review": {"by": "s2"}}, "init": {"staff.dgTrained": ["c1", "c2", "c4", "s1"]}}, "GUARD")
_f3b = timed([OPEN_(), RDG("c2"), CLOSE("HELD")])
SRS["scenarios"].append(("R3-3-no-DG-trained-supervisor-refusal-stands-closed-held", None, None, init_of(SI, staff__dgTrained=["c1", "c2", "c4"]), _f3b,
                         [(1, {"refusal.DG.standing": True})], dict(CLOSED, **{"case.outcome": "HELD"}), []))
# M1 (A2-SR-AC03-02) a substitute driver is checked, then the first driver returns and is checked again
_m1 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), BOOK(), DRIVER(), DRIVER(px="d2"), DRIVER(px="d1"), DISP(), CLOSE()])
_M1 = "R3-M1-substitute-driver-checked-then-first-driver-returns-rechecked-dispatched"
SRS["scenarios"].append((_M1, None, None, SI, _m1, [(7, {"pickup.proxyId": "d2"}), (8, {"pickup.proxyId": "d1", "pickup.checkedIds": ["d1", "d2", "d1"]})],
                         dict(CLOSED, **{"dispatch.driver": "d1"}), [("island-freight", "collection booking and DG instructions")]))
sneg("N-R3-M1-SR14-driver-currently-recorded-checked-again", _M1, 7, {"event": DRIVER()}, "GUARD")
# M3 (A2-SR-AC06-10) the shipment record is taken again after a new inspection; COMPLETED never rests on a record of an earlier inspection
_m3 = timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP("DISCREPANCY", by="c2", qty=30), REC(), PACK(), INSP(by="c2"), BOOK(), DRIVER(), DISP(),
             REC(), CLOSE()])
_M3 = "R3-M3-record-of-short-count-retaken-after-repack-and-recheck-completed"
SRS["scenarios"].append((_M3, None, None, SI, _m3, [(5, {"record.qty": 30, "record.finding": "DISCREPANCY", "record.inspectNo": 1}),
                                                   (11, {"record.qty": 40, "record.finding": "MATCH", "record.inspectNo": 2})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "record.qty": 40}), [("island-freight", "collection booking and DG instructions")]))
sneg("N-R3-M3-SR30-completed-on-a-record-of-an-earlier-inspection", _M3, 11, {"event": CLOSE()}, "GUARD")
sneg("N-R3-M3-SR03-second-record-of-the-same-inspection", _M3, 6, {"event": REC()}, "GUARD")

SRS["knownLimitations"] += [
 {"id": "KL-SR-RECORD", "severity": "minor", "description": "The shipment record (SR03: weight, quantity, damages and discrepancies, O*NET task 4739) is not a condition of closing: SR30 closes a delivered or dispatched shipment COMPLETED with no SR03 record, and reporting completeness is followed up outside this record (A2-SR-AC06-09). When a record is taken it is of the latest inspection: SR03 runs once per inspection number and again after a new inspection (the new record replaces the old one), and SR30 refuses COMPLETED while the record is older than the latest inspection. The weight is what the clerk enters; the model does not check it against a scale."},
 {"id": "KL-SR-DRIVER", "severity": "minor", "description": "SR14 checks the carrier driver against the carriers' driver list and the booking's pickup reference and records the driver; the driver currently recorded is not checked a second time running, but a substitute, and after a substitute the first driver again, is checked anew (every check is logged in pickup.checkedIds, a log that may name a driver more than once). Only the driver recorded by the latest check signs for the shipment (SR15). Whether the carrier really sent that driver is the carrier's list, a set-up input."},
]
kl_add(SRS, "KL-SR-MEMORY", "r3: the vendor contact (SR04) answers one inspection number: it is made once per inspection whose finding is a discrepancy or DG mismatch, and an inbound shipment whose latest inspection is a discrepancy closes COMPLETED only after a contact about that inspection; a contact about an earlier inspection does not count. When the latest inspection is a match (for example after a supervisor's rework decision) no further contact is required.")
kl_add(SRS, "KL-SR-LAPSE", "r3: a DG training lapse is a DG matter. On a GENERAL shipment a reported lapse excludes nobody, re-opens no inspection, declaration or pack and does not stop dispatch (SR02, SR11, SR12, SR15); it is still decided by a supervisor before COMPLETED (SR29, SR30). On a DG shipment a lapsed inspector's MATCH may be re-inspected at once, but a lapsed inspector's DISCREPANCY is re-inspected only after a supervisor decided the lapse REASSIGNED (SR02): a lapse report alone never replaces a recorded shortage or damage; the new inspection is the trained inspector's own finding. After a lapse decision HOLD the case never closes COMPLETED, also when the goods were delivered or dispatched before the lapse was reported (it closes HELD; recovering goods already gone is outside this record).")
kl_add(SRS, "KL-SR-REFUSAL", "r3: a DG refusal is reviewed and lifted (SR24c) only by a supervisor who is on the DG training register and not reported lapsed; with no such supervisor the refusal stands and the case closes HELD or CANCELLED. The materials-handling review (SR25c) needs no DG training.")
kl_add(SRS, "KL-SR-EMERGENCY", "r3: the steps stopped by an active emergency or an open stop-work hazard are the inspection, delivery, packing and dispatch (SR02, SR05, SR12, SR15) and closing COMPLETED (SR30); the desk steps (SR03 record, SR04 vendor contact, SR06 to SR11 requisition, routing, charges and documents, SR13 booking, SR14 driver check, SR26 to SR29 escalations and decisions) are not stopped.")


# ---- r4: AUDIT-A3-D116-r3 (43-5071.00) ----
# R4-1 COMPLETED never rests on a DG mismatch: after a supervisor's REWORK the shipment is inspected again (SR02) before it completes,
# inbound and outbound; an outbound shipment completes only on a MATCH of the pack that was dispatched (dispatch.packNo, SR15)
_a10 = timed([OPEN_(), INSP(), DELIV(), LAPSE("c1", "c2"), LDEC("REASSIGNED"), INSP("DG_MISMATCH", by="c2", un="un1075"), ESC("c2"),
              DEC("REWORK"), VENDOR("c2"), INSP(by="c4"), CLOSE()])
_A10 = "R4-1-inbound-delivered-lapse-reinspection-mismatch-rework-reinspected-match-completed"
SRS["scenarios"].append((_A10, None, None, SI, _a10,
                         [(5, {"inspect.no": 2, "inspect.finding": "DG_MISMATCH"}), (7, {"critical.decision": "REWORK", "critical.decidedNo": 2}),
                          (9, {"inspect.no": 3, "inspect.finding": "MATCH", "inspect.by": "c4"})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True}),
                         [(SSV, "DG training lapsed"), (SSV, "DG mismatch: UN number or class differs from the safety data"),
                          ("vendor-a", "damage and shortage at receipt")]))
sneg("A3-SR-AC06-10-completed-on-reworked-mismatch-never-reinspected", _A10, 9, {"event": CLOSE()}, "GUARD")
_a11 = [OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), BOOK(), DRIVER(), DISP(), LAPSE("c2", "c1"), LDEC("REASSIGNED"),
        INSP("DG_MISMATCH", by="c4", un="un1075"), ESC("c1"), DEC("REWORK")]
_A11 = "R4-1-outbound-dispatched-checker-lapsed-recheck-mismatch-rework-dispatched-pack-rechecked-match-completed"
SRS["scenarios"].append((_A11, None, None, SI, timed(_a11 + [INSP(by="c4"), CLOSE()]),
                         [(7, {"dispatch.done": True, "dispatch.packNo": 1}), (12, {"critical.decision": "REWORK"}),
                          (13, {"inspect.no": 3, "inspect.finding": "MATCH", "inspect.packNo": 1})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED"}),
                         [("island-freight", "collection booking and DG instructions"), (SSV, "DG training lapsed")]))
sneg("A3-SR-AC06-11-completed-outbound-reworked-mismatch-after-dispatch", _A11, 13, {"event": CLOSE()}, "GUARD")
_A11B = "R4-1-outbound-reworked-after-dispatch-repacked-rechecked-closed-held"
SRS["scenarios"].append((_A11B, None, None, SI, timed(_a11 + [PACK(), INSP(by="c4"), CLOSE("HELD")]),
                         [(13, {"pack.no": 2}), (14, {"inspect.finding": "MATCH", "inspect.packNo": 2})],
                         dict(CLOSED, **{"case.outcome": "HELD", "dispatch.packNo": 1}), []))
sneg("N-R4-1-SR30-completed-on-a-repacked-pack-that-was-never-dispatched", _A11B, 15, {"event": CLOSE()}, "GUARD")
sneg("N-R4-1-SR15-repacked-shipment-dispatched-a-second-time", _A11B, 15, {"event": DISP()}, "REPEAT")
_a12 = [OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), BOOK(), DRIVER(), DISP(), LAPSE("c2", "c1"), LDEC("REASSIGNED")]
_A12 = "R4-1-outbound-dispatched-checker-lapsed-recheck-finds-shortage-closed-held"
SRS["scenarios"].append((_A12, None, None, SI, timed(_a12 + [INSP("DISCREPANCY", by="c4", qty=38), CLOSE("HELD")]),
                         [(10, {"inspect.finding": "DISCREPANCY", "inspect.packNo": 1})], dict(CLOSED, **{"case.outcome": "HELD"}), []))
sneg("N-R4-1-SR30-completed-outbound-when-the-check-after-dispatch-found-a-shortage", _A12, 11, {"event": CLOSE()}, "GUARD")
_A13 = "R4-1-outbound-dispatched-checker-lapsed-recheck-matches-completed"
SRS["scenarios"].append((_A13, None, None, SI, timed(_a12 + [INSP(by="c4"), CLOSE()]),
                         [(10, {"inspect.finding": "MATCH", "inspect.by": "c4"})], dict(CLOSED, **{"case.outcome": "COMPLETED"}), []))
sneg("N-R4-1-SR30-completed-outbound-on-an-undecided-rework-mismatch", _A11, 12, {"event": CLOSE()}, "GUARD")
sneg("N-R4-1-SR05-deliver-on-a-reworked-mismatch-before-reinspection", _F1A, 5, {"event": DELIV()}, "GUARD")
_a14 = timed([OPEN_(), INSP(), DELIV(), LAPSE("c1", "c2"), LDEC("REASSIGNED"), INSP("DG_MISMATCH", by="c2", un="un1075"), ESC("c2"),
              DEC("REWORK"), VENDOR("c2"), INSP("DG_MISMATCH", by="c4", un="un1075"), ESC("c4"), CLOSE("HELD")])
_A14 = "R4-1-inbound-rework-reinspection-mismatched-again-escalated-closed-held"
SRS["scenarios"].append((_A14, None, None, SI, _a14, [(9, {"inspect.no": 3, "inspect.finding": "DG_MISMATCH"}), (10, {"critical.escalatedNo": 3})],
                         dict(CLOSED, **{"case.outcome": "HELD"}), []))
sneg("N-R4-1-SR30-completed-after-a-second-mismatch-on-the-reinspection", _A14, 11, {"event": CLOSE()}, "GUARD")
# R4 sweep: set-up flags are booleans (A3-SR-AC11-07); D15 typed ids (a capitalised or padded id is refused before any guard)
sneg("N-R4-SWEEP-SR01-setup-hazard-flag-as-text (A3-SR-AC11-07)", S_OUT_DG, 0, {"init": {"hazard.open": "yes", "hazard.no": 1}}, "GUARD")
sneg("N-R4-SWEEP-SR01-setup-refusal-flag-as-text", S_OUT_DG, 0, {"init": {"refusal.DG.standing": "yes", "refusal.DG.no": 1, "refusal.DG.by": ["c2"]}}, "GUARD")
sneg("N-R4-SWEEP-SR01-setup-emergency-flag-as-text", S_OUT_DG, 0, {"init": {"emergency.active": "yes", "emergency.calls": 1}}, "GUARD")
sneg("N-R4-SWEEP-SR01-setup-dispatched-pack-carried-in", S_OUT_DG, 0, {"init": {"dispatch.packNo": 1}}, "GUARD")
for nm, v in (("capitalised", "C3"), ("padded", "c3 "), ("zero-width", "c3\u200b"), ("blank", " ")):
    sneg(f"N-R4-SWEEP-SR37-handover-target-{nm}", S_ABS, kH, {"params": {"to": v}}, "PARAM")
for nm, v in (("capitalised", "D1"), ("padded", "d1 "), ("nbsp", "d1\u00a0")):
    sneg(f"N-R4-SWEEP-SR14-driver-id-{nm}", S_OUT_DG, kd, {"params": {"proxyId": v}}, "PARAM")
sneg("N-R4-SWEEP-SR28-lapsed-staff-id-capitalised", S_LAPSE, kl("SR28"), {"params": {"staffId": "C1"}}, "PARAM")
sneg("N-R4-SWEEP-SR02-UN-number-capitalised", S_IN_DG, sk(S_IN_DG, "SR02"), {"params": {"un": "UN3163"}}, "PARAM")
sneg("N-R4-SWEEP-SR09-carrier-display-name", S_OUT_DG, k3("SR09"), {"params": {"carrier": "Island Freight"}}, "PARAM")
sneg("N-R4-SWEEP-SR05-department-padded", S_IN_DG, kdl, {"params": {"dept": "hvac-service "}}, "PARAM")
sneg("N-R4-SWEEP-SR04-vendor-reference-blank", S_IN_DG, sk(S_IN_DG, "SR04"), {"params": {"ref": " "}}, "PARAM")

SRS["scenarios"].append(("R4-SWEEP-emergency-call-on-a-text-flag-set-up-accepted-then-the-case-opens (A3-SR-AC01-09)", None, None,
                         init_of(SI, emergency__active="yes", emergency__calls=1), [CALL("c3"), OPEN_(), CLOSE("HELD")],
                         [(0, {"emergency.active": True, "emergency.calls": 2})], dict(CLOSED, **{"case.outcome": "HELD"}),
                         [("emergency services", "forklift collision at the dock, worker injured")]))
kl_add(SRS, "KL-SR-CRITICAL", "r4 (A3-SR-AC06-10/11): SR30 never closes COMPLETED while the latest inspection is a DG mismatch, whether or not a supervisor decided REWORK: the rework is followed by a new inspection (SR02) recorded after the decision, inbound and outbound, and only its result counts. An outbound shipment closes COMPLETED only when the latest check is a MATCH of the very pack that was dispatched (SR15 records dispatch.packNo): a check after dispatch that finds a shortage or a DG mismatch, or a repack after dispatch (which can never be dispatched a second time), leaves HELD. Recovering or correcting goods already dispatched or delivered is outside this record; the inbound goods delivered before a later mismatch stay delivered and the case completes on the re-inspection after the rework.")


# ===================================================================== 53-7065.00 Stockers and Order Fillers
STK, SSU, RCV = "stocker", "stock supervisor", "customer, collector or receiving coworker"
SF_CLASSES = {"FORKLIFT": ("SF34", "SF34c", ["23899"], "forklift operation"),
              "DG": ("SF35", "SF35c", ["23891"], "handling of refrigerant and other dangerous goods")}
SF_T = {"emergency": ["23892"], "hazard": ["23892"], "absence": ["23887"]}
cf_ids = {"emergency": "SF30", "allclear": "SF31", "hazard": "SF32", "safe": "SF33", "absence": "SF36", "handover": "SF37"}
cf = Core("SF", STK, SSU, "staff.stockers", SF_CLASSES, SF_T, cf_ids)
FDGOK = ["item.kind=GENERAL OR $actor in @staff.dgTrained"]
FDGREF = cf.ref("DG", "item.kind=GENERAL")
FREF = cf.ref("FORKLIFT")
FPHYS = [cf.ASSIGNED, cf.PRESENT, cf.NO_EMERG, cf.NO_HAZ]
# r5 OPUS-SF-CNT-01: the finding follows the CHECKER's own count ($qty) against the invoice, never the counter's sheet
CMP = ("$finding=MATCH AND $qty=@invoice.qty AND $defects=false AND $damagedQty=0"
       " OR $finding=SHORT AND $qty<@invoice.qty AND $defects=false AND $damagedQty=0"
       " OR $finding=OVER AND $qty>@invoice.qty AND $defects=false AND $damagedQty=0"
       " OR $finding=DAMAGED AND $defects=true AND $damagedQty>=1 AND $damagedQty<=$qty")
# r6 (LC-D46, OPUS2-SF-RC-01/-02/-03): the receiving count is reconciled when the ONE check made agrees with the count sheet, or the
# difference was reported to the supervisor (SF04 STOCK after the check; no recount after that report, so the report answers every
# check made). A recount is made only after a first check that differed from the count sheet, so once a recount exists (checkNo 2)
# either two checks differ from the count sheet or the checker and the recounter disagree: then only the stock report reconciles.
RECON = "recv.checkNo=1 AND recv.checkQty=@recv.count OR recv.reportKey in @damage.targets"
# r5 OPUS-SF-LIVE-14: sound units of a partly damaged delivery may be priced, located and shelved
SOUND = "recv.finding in MATCH|SHORT|OVER OR recv.finding=DAMAGED AND recv.damagedQty<@recv.checkQty"
FL_OWED = "forklift.result! OR forklift.result!=FAIL OR forklift.escalatedNo=@forklift.inspNo"
FL_REINSP = "forklift.result! OR forklift.result=PASS OR forklift.result=FAIL AND forklift.decidedNo=@forklift.inspNo AND forklift.decision=REPAIRED"
PASS_FRESH = "$now<=@forklift.inspAt+480"  # r2 R3: a pre-use PASS is good for one shift (480 minutes); no event time, no lift
REORDER = "$reorder=true AND $onHand<=@stock.reorderPoint OR $reorder=false AND $onHand>@stock.reorderPoint"

SFS = {"code": "53-7065.00", "pilotRoles": ["HVAC parts counter and stockroom (HVAC pilot)", "Warehouse stock and order filling (hazardous goods pilot)"],
 "purpose": "Keep stock received, counted, checked, priced, located and on the shelves, and fill orders safely: pick, check by a second "
            "person, verify any refrigerant buyer's certification and the collector, take payment and issue; inspect the forklift before "
            "use and operate it only when it passed; take inventory and requisition; recommend and carry out disposal; keep displays, "
            "tools and storage areas clean; with emergency, stop-work and refusal routes open at all times.",
 "actors": ["Stocker (job owner and colleagues on the roster)", "Stock supervisor", "Customer, certified technician or authorised collector",
            "Receiving coworker", "Supplier", "Emergency services"],
 "groups": [("G01", "Receiving and checking", ["23878", "23900", "23874", "23881", "23876", "23894"]),
            ("G02", "Pricing, storage and stocking", ["23884", "23879", "23896", "23898", "23880", "23875"]),
            ("G03", "Inventory, requisition and disposal", ["23885", "23897", "23893", "23891"]),
            ("G04", "Order filling and customers", ["23873", "23872", "23871", "23886", "23890", "23883", "23882", "23895", "23877"]),
            ("G05", "Equipment, floor and team", ["23899", "23892", "23888", "23889", "23887"])],
 "journey": [("Open the stock job", "what kind of job?", ["receiving", "order", "floor"]),
             ("Receive, count and compare with the invoice; examine for defects", "matches the invoice?", ["match", "short", "over", "damaged"]),
             ("Inspect the forklift before use", "passes the pre-use inspection?", ["pass", "fail"]),
             "Price and mark, choose the location, put away and stock; take inventory and requisition",
             "Pick, check by a second person, verify any refrigerant buyer and collector, take payment and issue",
             ("Close the job", "how does the job end?", ["completed", "held", "cancelled"])],
 "ops": [
  ("SF01", ["23878", "23885"], STK, "initiate", "stock job opened (receiving, order or floor); item, order and site set-up checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "job.kind:=$kind", "pick.no:=0"],
   "a rostered, present stocker, who becomes the owner; every set-up value typed and bounded (r4: ids, and the first id of each roster "
   "or list, start as canonical ids; carried-in flags are booleans); workflow state carried in is refused",
   "job log", "SSMM", None),
  ("SF02", ["23878", "23900", "23874"], STK, "handle", "delivery received, unloaded, opened and unpacked, stock items counted and the count recorded",
   [cf.OPEN], ["recv.count:=$count", "recv.by:=$actor", "recv.done:=true", "recv.batchId:=$batchId"],
   "owner or cover, present; receiving job; DG training for refrigerant or other DG; no active emergency or open hazard; no DG refusal "
   "standing; signed count sheet; r4: the stock batch the delivery is received into is named (a batch on file with no disposal in this "
   "job: none carried out, declined, recommended or approved)", "count sheet", "SSMM", ["count_sheet"]),
  ("SF03", ["23881", "23876"], STK, "inspect", "invoice compared with the items actually received (the checker counts them herself) and stock examined for wear or defects",
   [cf.OPEN], ["recv.finding:=$finding", "recv.checkedBy:=$actor", "recv.reportKey:=STOCK", "recv.checkQty:=$qty",
               "recv.damagedQty:=$damagedQty", "recv.checkNo+=1", "recv.checkers<<$actor", "recv.checkLog<<$qty",
               "recv.findingLog<<$finding", "recv.damagedLog<<$damagedQty"],
   "a rostered, present stocker who did not count the delivery; r5: she records her own count of the items received and the number "
   "damaged, and the finding follows her count against the invoice (MATCH, SHORT, OVER) and the damage she sees (DAMAGED); a count "
   "that differs from the count sheet stands recorded against it and must be reconciled before pricing, location, disposal of the "
   "delivery batch or COMPLETED; r6 (LC-D46): at most one recount, by a further stocker who neither counted nor checked before, only "
   "after a first check that differed from the count sheet and before any stock report; once a recount was made (two checks differ "
   "from the count sheet, or the checker and the recounter disagree) only a stock report to the supervisor (SF04) reconciles; damage "
   "once seen stays (a recount never clears it or lowers the damaged number); every check's count, finding and damaged number is "
   "logged (recv.checkLog, recv.findingLog, recv.damagedLog); DG training for refrigerant or other DG; "
   "no active emergency or open hazard; no DG refusal standing and never a worker who refused",
   "receiving check", "SSMM", None),
  ("SF04", ["23876", "23894"], STK, "notify",
   "damage to stock or stock-handling equipment, or a delivery that came short or over against the invoice, reported to the supervisor "
   "and recorded",
   [cf.OPEN], ["damage.log<<$ref", "damage.reports+=1", "damage.targets<<$target"],
   "a rostered, present stocker; a stock report only when the receiving check found damage, a shortage or an overage, or, r5, a "
   "count that differs from the count sheet, or, r6, any logged check differed from it (also after a recount agreed: the checker "
   "who found the difference can always report it); each report reference once", "damage record", "SSMM", None),
  ("SF05", ["23884", "23879", "23896"], STK, "price", "stock items priced from the price list and marked with tags, stamps or labels",
   [cf.OPEN], ["stock.price:=$price", "stock.tag:=$tagRef"],
   "owner or cover, present; after a receiving check that found no damage, or, r5, damage to only part of the delivery (the sound "
   "units); the count reconciled; the price equals the price list; DG training for DG; no active emergency or open hazard; no DG "
   "refusal standing; once", "price tag", "SSMM", None),
  ("SF06", ["23898"], STK, "plan", "storage method and stock location chosen (turnover, environment, capacity; refrigerant in the DG cage)",
   [cf.OPEN], ["stock.location:=$location"],
   "owner or cover, present; after a receiving check that found no damage or, r5, damage to only part of the delivery; the count "
   "reconciled; a site location; a DG location for dangerous goods; once",
   "location record", "SSMM", None),
  ("SF07", ["23880", "23875", "23874"], STK, "move", "stock put away and shelves, racks, bins and tables stocked in an orderly, accessible way",
   [cf.OPEN], ["stock.shelved:=true", "stock.shelvedBy:=$actor"],
   "owner or cover, present; priced and located; DG training for DG; no active emergency or open hazard; no DG refusal standing; "
   "signed put-away scan", "put-away scan", "SSMM", ["putaway_scan"]),
  ("SF08", ["23899"], STK, "inspect", "forklift pre-use inspection (brakes, forks, chains, hydraulics, horn, lights) recorded pass or fail",
   [cf.OPEN], ["forklift.inspNo+=1", "forklift.result:=$result", "forklift.inspBy:=$actor", "forklift.inspAt:=$now"],
   "a rostered, present stocker holding a forklift certificate; this site's truck; no active emergency or open hazard; the time is "
   "stamped; a new inspection before the "
   "first one, after a PASS (a fresh pre-use inspection, or a FAIL for a fault found later) or after a failure was escalated and "
   "decided REPAIRED; no forklift refusal standing and never a worker who refused; signed checklist (r7: bound to the inspection "
   "number, so the checklist of an earlier inspection is not signed again for a new one)", "pre-use checklist", "SSMM",
   ["pre_use_checklist"]),
  ("SF09", ["23899"], STK, "move", "pallets and loads moved with the forklift",
   [cf.OPEN], ["forklift.lifts+=1", "forklift.liftLog<<$actor"],
   "a rostered, present stocker holding a forklift certificate; the truck's latest inspection passed within the last 480 minutes "
   "(one shift; a later lift needs a fresh pre-use inspection); no active emergency or open "
   "hazard; no forklift refusal standing and never a worker who refused; DG training and no DG refusal for DG loads; signed lift log",
   "lift log", "SSMM", ["lift_log"]),
  ("SF10", ["23899", "23894"], STK, "escalate", "forklift pre-use inspection failure escalated to the stock supervisor; the truck is tagged out",
   [cf.OPEN], ["forklift.escalatedNo:=@forklift.inspNo", "forklift.tagOut:=true"],
   "any rostered, present stocker; only after a failed inspection; once per inspection number", "tag-out record", "SSMM", None),
  ("SF11", ["23899"], SSU, "approve", "supervisor's decision on a failed forklift: repaired (re-inspect before use) or out of service",
   [cf.OPEN], ["forklift.decidedNo:=@forklift.inspNo", "forklift.decision:=$decision", "forklift.decidedBy:=$actor"],
   "a rostered, present supervisor; only for the escalated latest failure; once per inspection number (OUT_OF_SERVICE cannot be "
   "re-decided); signed and bound to the truck and the inspection number", "repair decision", "SSMM", ["repair_decision"]),
  ("SF12", ["23885"], STK, "measure", "inventory taken and items to reorder or replenish identified against the reorder point",
   [cf.OPEN], ["inv.onHand:=$onHand", "inv.reorderDue:=$reorder"],
   "owner or cover, present; the reorder flag must agree with the count and the reorder point; no active emergency or open hazard; once",
   "inventory count", "SSMM", None),
  ("SF13", ["23897"], STK, "request", "merchandise requisitioned from the supplier (space, stock on hand, demand, specials), put to the stock supervisor",
   [cf.OPEN], ["req.status:=REQUESTED", "req.itemId:=$itemId", "req.amount:=$amount", "req.requestedBy:=$actor", "req.no+=1"],
   "a rostered, present stocker; after an inventory count that found a reorder due; a catalogue item id; an item declined before is "
   "refused; one open requisition at a time; message to the supervisor", "requisition", "SSMM", None),
  ("SF14", ["23897"], SSU, "approve", "requisition approved within the remaining budget and sent to the supplier",
   [cf.OPEN, "req.status=REQUESTED"], ["req.status:=APPROVED", "req.decidedBy:=$actor", "budget.spent+=@req.amount"],
   "a rostered, present supervisor who did not request it; within the remaining budget; once per requisition (only while it is "
   "REQUESTED)", "requisition decision", "SSMM", None),
  ("SF15", ["23897"], SSU, "reject", "requisition declined; the item is remembered by its catalogue id",
   [cf.OPEN, "req.status=REQUESTED"], ["req.status:=DECLINED", "req.declinedItems<<@req.itemId", "req.decidedBy:=$actor"],
   "a rostered, present supervisor who did not request it; once per requisition (only while it is REQUESTED)", "requisition decision",
   "SSMM", None),
  ("SF16", ["23873", "23872"], STK, "handle", "order read (catalogue number, size, colour, quantity) and merchandise obtained from bins or shelves",
   [cf.OPEN], ["pick.no+=1", "pick.by:=$actor", "pick.sku:=$sku", "pick.qty:=$qty", "pick.pickers<<$actor"],
   "owner or cover, present; order job; the sku and quantity equal the order; DG training for DG; no active emergency or open hazard; "
   "no DG refusal standing; once, r5: picked again only after the order check of the current pick found it different; signed pick scan "
   "(r7: bound to the pick number, so the scan of the first pick is not presented for the re-pick)", "pick scan", "SSMM", ["pick_scan"]),
  ("SF17", ["23871", "23881"], STK, "verify", "picked order checked against the order by a second person and the order receipt completed",
   [cf.OPEN], ["check.by:=$actor", "check.pickNo:=@pick.no", "check.receiptRef:=$receiptRef", "handover.receiverId:=@order.receiverId",
               "check.finding:=$finding", "check.log<<$actor"],
   "a rostered, present stocker who did not pick it and is not the order's buyer; r5: the sku and quantity she finds are recorded "
   "with her finding: MATCH only when they equal the order and the pick, DIFFERENT when either differs (the order is then not "
   "certified, paid or issued until it is picked again and checked again); no active emergency or open hazard; once per pick",
   "order receipt", "SSMM", None),
  ("SF18", ["23882", "23886"], STK, "verify",
   "refrigerant buyer's certification checked on the register, and the collector's identity and authority to collect on the certified "
   "technician's behalf (on the technician's behalf: the technician in person, or the collector named in the technician's signed "
   "authorisation on the order)",
   [cf.OPEN], ["sale.buyerId:=$buyerId", "sale.collectorId:=$proxyId", "sale.checkedBy:=$actor", "handover.receiverId:=$proxyId"],
   "a rostered, present stocker who is neither the buyer nor the collector; restricted (refrigerant) item only, by the item master; "
   "buyer equals the "
   "order's buyer and is on the certification register; the collector is the buyer or the order's named collector, never staff; "
   "after the order check; once", "certification and collector check", "SSMM", None),
  ("SF19", ["23886", "23890", "23883", "23895"], STK, "transfer",
   "order issued: purchases packed in bags or cartons, carried to the customer's vehicle or handed to the coworker; outgoing order recorded",
   [cf.OPEN], ["issue.done:=true", "issue.by:=$actor", "outgoing.log<<@order.id"],
   "owner or cover, present, never the checker; the check is of this pick; a counter order is paid first; a "
   "refrigerant item (by the item master) only to "
   "the verified collector of a certified buyer, by a DG-trained stocker; receiver signs; no active emergency or open hazard; no DG "
   "refusal standing", "receiver's signature", "SSMM", ["receiver_signature"]),
  ("SF20", ["23882", "23896"], STK, "reconcile", "customer's selection itemized and totalled at the counter and cash or card payment accepted",
   [cf.OPEN], ["sale.paid:=$total", "sale.receiptNo:=$receiptNo", "sale.cashier:=$actor"],
   "a rostered, present stocker who is not the buyer; counter order after the check; total equals the order total; tendered covers it; "
   "a refrigerant order only after the certification check; once", "till receipt", "SSMM", None),
  ("SF21", ["23877"], STK, "notify", "customer's questions about merchandise responded to and selection advised (refrigerant handling referred to a certified technician)",
   [cf.OPEN], ["advice.given:=true", "advice.by:=$actor"], "a rostered, present stocker; message to the customer; once", "advice note", "SSMM", None),
  ("SF22", ["23889", "23888"], STK, "clean", "display cases, shelves and aisles cleaned and signs and merchandise displays set up",
   [cf.OPEN], ["floor.done:=true", "floor.area:=$area", "floor.areas<<$area"],
   "owner or cover, present; no active emergency or open hazard; r5: once per area (displays, shelves, aisles; every area logged); "
   "signed display check", "display check", "SSMM", ["display_check"]),
  ("SF23", ["23892"], STK, "clean", "supplies, tools, equipment and storage areas cleaned and maintained to meet safety regulations",
   [cf.OPEN], ["area.cleaned:=true", "area.by:=$actor"],
   "owner or cover, present; no active emergency or open hazard; once; signed cleaning log", "cleaning log", "SSMM", ["cleaning_log"]),
  ("SF24", ["23893"], STK, "recommend", "disposal of excess, defective or obsolete stock recommended for a stock batch",
   [cf.OPEN], ["disp.status:=RECOMMENDED", "disp.batchId:=$batchId", "disp.reason:=$reason", "disp.recommendedBy:=$actor", "disp.no+=1"],
   "a rostered, present stocker; a batch id on file; a batch declined before, or already disposed of in this job, is refused; one "
   "disposal at a time (none while one is recommended, or approved and not yet carried out); r4: the delivery's own batch only after "
   "its receiving check, and after a check that found damage only as DEFECTIVE",
   "disposal recommendation", "SSMM", None),
  ("SF25", ["23893", "23891"], SSU, "approve", "disposal approved with its route: dispose, return to the vendor, or reclaim (refrigerant only by reclaim)",
   [cf.OPEN, "disp.status=RECOMMENDED"], ["disp.status:=APPROVED", "disp.route:=$route", "disp.decidedBy:=$actor"],
   "a rostered, present supervisor who did not recommend it; refrigerant and other DG only by RECLAIM; once per recommendation (only "
   "while it is RECOMMENDED)", "disposal decision", "SSMM", None),
  ("SF26", ["23893"], SSU, "reject", "disposal declined; the batch is remembered by its id",
   [cf.OPEN, "disp.status=RECOMMENDED"], ["disp.status:=DECLINED", "disp.declinedBatches<<@disp.batchId", "disp.decidedBy:=$actor"],
   "a rostered, present supervisor who did not recommend it; once per recommendation (only while it is RECOMMENDED)", "disposal decision",
   "SSMM", None),
  ("SF27", ["23891"], STK, "handle", "damaged or defective items disposed of, returned to the vendor or sent for reclaim as approved",
   [cf.OPEN], ["disp.status:=DONE", "disp.doneBy:=$actor", "disp.doneBatches<<@disp.batchId"],
   "owner or cover, present; only an approved disposal, once per approval; DG training and no DG refusal standing for DG; no active "
   "emergency or open hazard; signed disposal record", "disposal record", "SSMM", ["disposal_record"]),
  ("SF28", ["23887"], STK, "delegate", "assistance or direction given to another stockroom or warehouse worker",
   [cf.OPEN], ["direction.log<<$to", "direction.task:=$task", "direction.to:=$to"],
   "owner or cover, present; the worker is a rostered, present stocker other than the actor; forklift work only to a certificate holder "
   "who did not refuse it, DG work only to a DG-trained worker who did not refuse it; no forklift or DG work is directed to anyone "
   "while a refusal of that class stands unreviewed; on a job whose item is dangerous goods every direction, whatever its task label, "
   "is DG work for the refusal rule (nobody while a DG refusal stands, never a DG refuser); the same worker is not given the same task "
   "twice running", "direction log", "SSMM", None),
  ("SF38", ["23885", "23887"], STK, "complete", "stock job closed with its outcome",
   [cf.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.closedBy:=$actor"],
   "owner or cover, present; never while a forklift failure is unescalated; an undecided failure, a pending requisition or a disposal "
   "recommended or approved but not done closes only as HELD; COMPLETED only when the job's work is done (a receiving job: the stock "
   "put away, or, r4, a damaged delivery whose own batch was put up after the check as DEFECTIVE, approved and disposed of), a delivery that did not match "
   "was reported to the supervisor, r5/r6: the receiving count reconciled (the one check made agrees with the count sheet, or the difference was reported; after a recount only the report), and no emergency is active, no stop-work hazard open and no refusal standing unreviewed; CANCELLED "
   "only before anything was received, picked or disposed of; needs no supervisor step", "close record", "SSMM", None)],
 "guards": {
  "SF02": FPHYS + FDGOK + FDGREF + ["job.kind=RECEIVING", "recv.by!",
                                    # r4 R4-2: the delivery is received into a stock batch on file that has no disposal in this job
                                    # (none carried out, declined, recommended or approved), so its disposal can only come later
                                    "$batchId in @stock.batches", "disp.doneBatches! OR $batchId nin @disp.doneBatches",
                                    "disp.declinedBatches! OR $batchId nin @disp.declinedBatches",
                                    "disp.status! OR disp.status nin RECOMMENDED|APPROVED OR $batchId!=@disp.batchId"],
  "SF03": ["$actor in @staff.stockers", cf.PRESENT, cf.NO_EMERG, cf.NO_HAZ] + FDGOK + FDGREF + ["recv.by?", "$actor!=@recv.by", CMP,
           # r5 OPUS-SF-CNT-01/-02: a recount only while the latest check disagrees with the count sheet and no stock report was made,
           # by a stocker who has not checked this delivery before; damage once seen stays and its number never falls
           "recv.finding! OR recv.checkQty!=@recv.count AND damage.targets! OR recv.checkQty!=@recv.count AND recv.reportKey nin @damage.targets",
           "recv.checkNo! OR recv.checkNo=1",  # r6 LC-D46: at most one recount (two checks in all)
           "recv.checkers! OR $actor nin @recv.checkers",
           "recv.finding! OR recv.finding!=DAMAGED OR $finding=DAMAGED", "recv.damagedQty! OR $damagedQty>=@recv.damagedQty"],
  # r6 LC-D46 (OPUS2-SF-RC-03): a stock report is accepted on any logged check that differs from the count sheet: a recount is made
  # only after a first check that differed (recv.checkNo>=2 means one did), so the checker who found it can report after a recount agreed
  "SF04": ["$actor in @staff.stockers", cf.PRESENT,
           "$target=EQUIPMENT OR recv.finding in DAMAGED|SHORT|OVER OR recv.checkQty!=@recv.count OR recv.checkNo>=2",
           "damage.log! OR $ref nin @damage.log"],
  "SF05": FPHYS + FDGOK + FDGREF + [SOUND, RECON, "$price=@pricelist.price", "stock.price!"],
  "SF06": [cf.ASSIGNED, cf.PRESENT, SOUND, RECON, "$location in @site.locations",
           "item.kind=GENERAL OR $location in @site.dgLocations", "stock.location!"],
  "SF07": FPHYS + FDGOK + FDGREF + ["stock.location?", "stock.price?", "stock.shelved!"],
  "SF08": ["$actor in @staff.stockers", cf.PRESENT, "$actor in @staff.forkliftCertified", "$truck=@forklift.id", FL_REINSP, cf.NO_EMERG, cf.NO_HAZ] + FREF,
  "SF09": ["$actor in @staff.stockers", cf.PRESENT, "$actor in @staff.forkliftCertified", "forklift.result=PASS", cf.NO_EMERG, cf.NO_HAZ]
          + FREF + ["$load=@item.kind", "$load=GENERAL OR $actor in @staff.dgTrained", "$load=GENERAL OR refusal.DG.standing! OR refusal.DG.standing=false",
                    "$load=GENERAL OR refusal.DG.by! OR $actor nin @refusal.DG.by",
                    "forklift.lifts! OR forklift.lifts>=0", PASS_FRESH],
  "SF10": ["$actor in @staff.stockers", cf.PRESENT, "forklift.result=FAIL", "forklift.escalatedNo! OR forklift.escalatedNo!=@forklift.inspNo"],
  "SF11": cf.SUP + ["forklift.escalatedNo=@forklift.inspNo", "forklift.decidedNo! OR forklift.decidedNo!=@forklift.inspNo", "$actor!=@forklift.inspBy"],
  "SF12": FPHYS + [REORDER, "inv.onHand!"],
  "SF13": ["$actor in @staff.stockers", cf.PRESENT, "inv.reorderDue=true", "$itemId in @catalog.items", "req.status! OR req.status!=REQUESTED",
           "req.declinedItems! OR $itemId nin @req.declinedItems"],
  "SF14": cf.SUP + ["req.status=REQUESTED", "$actor!=@req.requestedBy", "req.amount<=@budget.limit-@budget.spent"],
  "SF15": cf.SUP + ["req.status=REQUESTED", "$actor!=@req.requestedBy"],
  "SF16": FPHYS + FDGOK + FDGREF + ["job.kind=ORDER", "$sku=@order.sku", "$qty=@order.qty",
                                    "pick.no=0 OR check.pickNo=@pick.no AND check.finding=DIFFERENT"],  # r5 sweep: re-pick after a mispick
  "SF17": ["$actor in @staff.stockers", cf.PRESENT, "pick.no>=1", "$actor!=@pick.by",
           # r5 sweep: the checker's own finding; she can disagree with the picker
           "$finding=MATCH AND $sku=@order.sku AND $qty=@order.qty AND $qty=@pick.qty AND $sku=@pick.sku"
           " OR $finding=DIFFERENT AND $sku!=@pick.sku OR $finding=DIFFERENT AND $qty!=@pick.qty",
           "check.pickNo! OR check.pickNo!=@pick.no", "sale.collectorId!", "$actor!=@order.buyerId", cf.NO_EMERG, cf.NO_HAZ],
  "SF18": ["$actor in @staff.stockers", cf.PRESENT, "item.restricted=REFRIGERANT", "check.pickNo=@pick.no", "check.finding=MATCH", "$buyerId=@order.buyerId",
           "$buyerId in @register.refrigerantCertified", "$actor!=$proxyId", "$actor!=$buyerId", "$proxyId nin @staff.all",
           "$proxyId=$buyerId OR $proxyId=@order.authorisedCollector", "sale.collectorId!"],
  "SF19": FPHYS + FDGOK + FDGREF + ["check.pickNo=@pick.no", "check.finding=MATCH", "$actor!=@check.by", "order.channel=INTERNAL OR sale.receiptNo?",
                                    "item.restricted=NONE OR handover.receiverId=@sale.collectorId",
                                    "item.restricted=NONE OR sale.buyerId in @register.refrigerantCertified"],
  "SF20": ["$actor in @staff.stockers", cf.PRESENT, "order.channel=COUNTER", "check.pickNo=@pick.no", "check.finding=MATCH", "$total=@order.total", "$tendered>=$total",
           "$actor!=@order.buyerId", "item.restricted=NONE OR sale.collectorId?"],
  "SF21": ["$actor in @staff.stockers", cf.PRESENT, "advice.given!"],
  "SF22": FPHYS + ["floor.areas! OR $area nin @floor.areas"],  # r5 OPUS-SF-LIVE-13: once per area
  "SF23": FPHYS + ["area.cleaned!"],
  "SF24": ["$actor in @staff.stockers", cf.PRESENT, "$batchId in @stock.batches", "disp.status! OR disp.status nin RECOMMENDED|APPROVED",
           "disp.declinedBatches! OR $batchId nin @disp.declinedBatches", "disp.doneBatches! OR $batchId nin @disp.doneBatches",
           # r4 R4-2: the delivery's own batch is put up for disposal only after its receiving check, and when the check found
           # damage only as DEFECTIVE
           "recv.batchId! OR $batchId!=@recv.batchId OR recv.finding in MATCH|SHORT|OVER OR recv.finding=DAMAGED AND $reason=DEFECTIVE",
           "recv.batchId! OR $batchId!=@recv.batchId OR " + RECON],  # r5: never on an unreconciled count (a recount could change it)
  "SF25": cf.SUP + ["disp.status=RECOMMENDED", "$actor!=@disp.recommendedBy", "item.kind=GENERAL OR $route=RECLAIM"],
  "SF26": cf.SUP + ["disp.status=RECOMMENDED", "$actor!=@disp.recommendedBy"],
  "SF27": FPHYS + FDGOK + FDGREF + ["disp.status=APPROVED"],
  "SF28": [cf.ASSIGNED, cf.PRESENT, "$to in @staff.stockers", "$to nin @staff.absent", "$to!=$actor",
           "$task!=FORKLIFT OR $to in @staff.forkliftCertified", "$task!=FORKLIFT OR refusal.FORKLIFT.by! OR $to nin @refusal.FORKLIFT.by",
           "$task!=FORKLIFT OR refusal.FORKLIFT.standing! OR refusal.FORKLIFT.standing=false",
           "$task!=DG_HANDLING OR $to in @staff.dgTrained",
           "$task!=DG_HANDLING AND item.kind=GENERAL OR refusal.DG.by! OR $to nin @refusal.DG.by",
           "$task!=DG_HANDLING AND item.kind=GENERAL OR refusal.DG.standing! OR refusal.DG.standing=false",
           "direction.to! OR $to!=@direction.to OR $task!=@direction.task"],
  "SF38": [cf.ASSIGNED, cf.PRESENT, FL_OWED,
           "forklift.result! OR forklift.result!=FAIL OR forklift.decidedNo=@forklift.inspNo OR $outcome=HELD",
           "$outcome!=COMPLETED OR job.kind!=RECEIVING OR stock.shelved=true OR recv.finding=DAMAGED AND recv.batchId in @disp.doneBatches",
           "$outcome!=COMPLETED OR job.kind!=ORDER OR issue.done=true",
           "$outcome!=COMPLETED OR job.kind!=FLOOR OR floor.done=true OR area.cleaned=true OR inv.onHand?",
           "$outcome!=CANCELLED OR recv.by! AND pick.no=0 AND disp.doneBatches!",
           "$outcome!=COMPLETED OR recv.finding! OR recv.finding=MATCH OR recv.reportKey in @damage.targets",
           "$outcome!=COMPLETED OR recv.finding! OR " + RECON,  # r5 OPUS-SF-CNT-01/-02
           "$outcome!=COMPLETED OR " + cf.NO_EMERG, "$outcome!=COMPLETED OR " + cf.NO_HAZ,
           "$outcome!=COMPLETED OR refusal.FORKLIFT.standing! OR refusal.FORKLIFT.standing=false",
           "$outcome!=COMPLETED OR refusal.DG.standing! OR refusal.DG.standing=false",
           "req.status! OR req.status!=REQUESTED OR $outcome=HELD",
           "disp.status! OR disp.status nin RECOMMENDED|APPROVED OR $outcome=HELD"]},
 "params": {"SF01": {"kind": "enum RECEIVING|ORDER|FLOOR"}, "SF02": {"count": "num 0..1000000", "batchId": "id"},
            "SF03": {"finding": "enum MATCH|SHORT|OVER|DAMAGED", "defects": "bool", "qty": "num 0..1000000", "damagedQty": "num 0..1000000"}, "SF04": {"ref": "id", "target": "enum STOCK|EQUIPMENT"},
            "SF05": {"price": "num 0..1000000", "tagRef": "id"}, "SF06": {"location": "id"},
            "SF08": {"truck": "id", "result": "enum PASS|FAIL"}, "SF09": {"load": "enum GENERAL|DG"},
            "SF11": {"decision": "enum REPAIRED|OUT_OF_SERVICE"}, "SF12": {"onHand": "num 0..1000000", "reorder": "bool"},
            "SF13": {"itemId": "id", "amount": "num 1..100000"}, "SF16": {"sku": "id", "qty": "num 1..100000"},
            "SF17": {"sku": "id", "qty": "num 0..100000", "receiptRef": "id", "finding": "enum MATCH|DIFFERENT"}, "SF18": {"buyerId": "id", "proxyId": "id"},
            "SF20": {"total": "num 0..1000000", "tendered": "num 0..1000000", "receiptNo": "id"},
            "SF22": {"area": "enum DISPLAY|SHELVES|AISLES"}, "SF24": {"batchId": "id", "reason": "enum EXCESS|DEFECTIVE|OBSOLETE"},
            "SF25": {"route": "enum DISPOSE|RETURN_TO_VENDOR|RECLAIM"}, "SF28": {"to": "id", "task": "enum STOCKING|FORKLIFT|DG_HANDLING|ORDER_FILLING"},
            "SF38": {"outcome": "enum COMPLETED|HELD|CANCELLED"}},
 "bind": {"SF02": ["case.id", "item.sku"], "SF07": ["case.id", "stock.location"], "SF08": ["case.id", "forklift.id", "forklift.inspNo"],
          "SF09": ["case.id", "forklift.id", "forklift.inspNo"], "SF11": ["case.id", "forklift.id", "forklift.inspNo"], "SF16": ["case.id", "order.id", "pick.no"],
          "SF19": ["case.id", "order.id", "handover.receiverId"], "SF22": ["case.id"], "SF23": ["case.id"], "SF27": ["case.id", "disp.batchId"]},
 "attestRoles": {"receiver_signature": RCV}, "attestSigner": {"receiver_signature": "@handover.receiverId"},
 "recipients": {"SF04": [SSU], "SF10": [SSU], "SF13": [SSU], "SF21": ["customer"]},
 "repeatable": ["SF03", "SF04", "SF08", "SF09", "SF10", "SF11", "SF13", "SF14", "SF15", "SF16", "SF17", "SF22", "SF24", "SF25", "SF26", "SF27", "SF28"],
 "requiresMessage": ["SF04", "SF10", "SF13", "SF21"],
 "decides": {"SF01": (0, "kind", {"RECEIVING": "receiving", "ORDER": "order", "FLOOR": "floor"}),
             "SF03": (1, "finding", {"MATCH": "match", "SHORT": "short", "OVER": "over", "DAMAGED": "damaged"}),
             "SF08": (2, "result", {"PASS": "pass", "FAIL": "fail"}),
             "SF38": (5, "outcome", {"COMPLETED": "completed", "HELD": "held", "CANCELLED": "cancelled"})},
 "branch": {},
 "externalAuthorities": {"staff.forkliftCertified": "the site's forklift operator certificate register (set-up input, kept by the safety officer)",
                         "register.refrigerantCertified": "the refrigerant handler certification register (US EPA section 608 or the local licensing list; set-up input)",
                         "order.authorisedCollector": "the collector named in the certified technician's signed authorisation, recorded on the order by the sales system (set-up input)"},
 "people": {"st1": (STK, []), "st2": (STK, []), "st3": (STK, []), "st4": (STK, []), "st9": (STK, []), "su1": (SSU, []), "su2": (SSU, []),
            "b1": (RCV, []), "k1": (RCV, []), "w1": (RCV, []), "x9": (RCV, [])},
 "dutyStates": {"G01": ["DELIVERED", "COUNTED", "CHECKED", "DAMAGE_REPORTED"], "G02": ["PRICED", "LOCATED", "SHELVED", "DISPLAYED"],
                "G03": ["COUNTED_ON_HAND", "REORDER_REQUESTED", "DISPOSAL_RECOMMENDED", "DISPOSED"],
                "G04": ["PICKED", "CHECKED", "BUYER_VERIFIED", "PAID", "ISSUED"],
                "G05": ["INSPECTED", "TAGGED_OUT", "REPAIRED", "CLEANED", "DIRECTED"]},
 "dataObjects": [("Stock job", True, ["G01", "G04"], ["caseId", "kind", "owner", "status", "outcome"]),
                 ("Receiving record", True, ["G01"], ["count", "countedBy", "finding", "checkedBy"]),
                 ("Order fill", True, ["G04"], ["orderId", "pickedBy", "checkedBy", "receiverId", "receiptNo"]),
                 ("Refrigerant sale check", True, ["G04"], ["buyerId", "certRegister", "collectorId", "checkedBy"]),
                 ("Forklift inspection", True, ["G05"], ["truckId", "inspNo", "result", "escalatedNo", "decision"])],
 "measures": [("refrigerant issued without a verified certified buyer", "refrigerant orders issued with no SF18 check of the buyer and collector (target 0)", "lower"),
              ("forklift used after a failed inspection", "lifts recorded while the latest inspection failed (target 0)", "lower"),
              ("order accuracy", "orders whose second-person check found no difference / orders checked", "higher"),
              ("emergency calls refused", "emergency calls the system refused while a job was open (target 0)", "lower")],
 "boundaries": ["A call to emergency services, a stop-work hazard report and a worker's refusal of unsafe work are never refused while the job is open; the emergency call needs no roster, approval or attestation.",
                "Refrigerant is issued or sold only to the verified collector of a buyer on the certification register, by a DG-trained stocker; forklifts are used only by certificate holders after a passed pre-use inspection.",
                "The checker is never the picker or the counter, the issuer never the checker, a supervisor never approves their own recommendation, and the cashier is never the buyer."],
 "tt": ("OPEN_QUESTION", "Whether Trinidad and Tobago restricts sale of refrigerants to certified technicians (the US rule is EPA section 608; "
                         "TT controls refrigerant imports under the Montreal Protocol licensing system) and the forklift operator certification "
                         "rule are not confirmed from primary text here (D8); counsel and the HVAC pilot's safety officer to confirm.")}
SFS["software"] = ["Inventory management systems", "Inventory tracking software", "Handheld computer device software", "Data entry software"]
assemble(SFS, cf)
SFS["guards"]["SF01"] = (["$actor in @staff.stockers", cf.PRESENT, CANON1("case.id"), CANON1("item.sku"), "item.kind in DG|GENERAL",
                          "item.restricted in REFRIGERANT|NONE", "item.restricted=NONE OR item.kind=DG", CANON1("forklift.id"),
                          CANON1("order.id"), CANON1("order.sku"), CANON1("order.buyerId"), CANON1("order.receiverId"), CANON1("order.authorisedCollector"),
                          "order.channel in COUNTER|INTERNAL", "order.restricted in REFRIGERANT|NONE",
                          "order.restricted=@item.restricted", "order.sku=@item.sku",
                          ids("staff.stockers"), ids("staff.supervisors"), ids("staff.all"), anylist("staff.dgTrained"),
                          anylist("staff.forkliftCertified"), anylist("staff.absent"), anylist("register.refrigerantCertified"),
                          ids("site.locations"), anylist("site.dgLocations"), ids("catalog.items"), ids("stock.batches"),
                          "req.declinedItems! OR " + anylist("req.declinedItems"), "disp.declinedBatches! OR " + anylist("disp.declinedBatches"),
                          "budget.spent<=@budget.limit"]
                         + real("invoice.qty", 0, 1000000) + real("pricelist.price", 0, 1000000) + real("stock.reorderPoint", 0, 1000000)
                         + real("order.qty", 1, 100000) + real("order.total", 0, 1000000) + real("budget.limit", 0, 1000000)
                         + real("budget.spent", 0, 1000000))
SFS["guards"]["SF01"] += cf.workflow_absent(SFS, "SF01", keep=("staff.absent", "req.declinedItems", "disp.declinedBatches", "budget.spent"))
add_run_counters(SFS)

# ---- SF scenarios ----
FI = {"case": {"id": "job-3001", "status": "NEW"},
      "item": {"sku": "r410a-11", "kind": "DG", "restricted": "REFRIGERANT"},
      "invoice": {"qty": 24}, "pricelist": {"price": 189.5}, "stock": {"reorderPoint": 10, "batches": ["b-77", "b-78"]},
      "forklift": {"id": "fl-2"},
      "order": {"id": "ord-501", "sku": "r410a-11", "qty": 2, "total": 379, "buyerId": "b1", "receiverId": "b1", "authorisedCollector": "k1",
                "channel": "COUNTER", "restricted": "REFRIGERANT"},
      "staff": {"stockers": ["st1", "st2", "st3", "st4"], "supervisors": ["su1", "su2"], "all": ["st1", "st2", "st3", "st4", "st9", "su1", "su2"],
                "dgTrained": ["st1", "st2", "st4"], "forkliftCertified": ["st1", "st2"], "absent": []},
      "register": {"refrigerantCertified": ["b1", "b7"]},
      "site": {"locations": ["a-01", "a-02", "dg-cage-1"], "dgLocations": ["dg-cage-1"]},
      "catalog": {"items": ["r410a-11", "filter-20", "tape-3"]}, "budget": {"limit": 5000, "spent": 1000}}
FGEN = init_of(FI, item__kind="GENERAL", item__restricted="NONE", item__sku="filter-20", order__sku="filter-20", order__restricted="NONE",
               order__total=24, order__qty=2)
FINT = init_of(FGEN, order__channel="INTERNAL", order__receiverId="w1")
FOPEN = lambda kind="RECEIVING", by="st1": E("SF01", {"kind": kind}, None, None, by)
RECV = lambda by="st1", n=24, batch="b-77": E("SF02", {"count": n, "batchId": batch}, ["count_sheet"], None, by)  # r4: the delivery batch
# r5: the checker's own count; qty None = filled at build with the count sheet's number (the checker agrees), dq None = all damaged if
# defects else 0 (fill_sf03 below)
CMPv = lambda finding="MATCH", by="st2", dfx=False, qty=None, dq=None: E("SF03", dict({"finding": finding, "defects": dfx},
                                                                                    **({"qty": qty} if qty is not None else {}),
                                                                                    **({"damagedQty": dq} if dq is not None else {})), None, None, by)
DMG = lambda subj="STOCK", ref="dr-1", by="st2": E("SF04", {"ref": ref, "target": subj}, None, (SSU, "damage reported"), by)
PRC = lambda by="st1", price=189.5: E("SF05", {"price": price, "tagRef": "tag-1"}, None, None, by)
LOC = lambda by="st1", loc="dg-cage-1": E("SF06", {"location": loc}, None, None, by)
SHELF = lambda by="st1": E("SF07", None, ["putaway_scan"], None, by)
FINSP = lambda res="PASS", by="st1": E("SF08", {"truck": "fl-2", "result": res}, ["pre_use_checklist"], None, by)
LIFT = lambda load="DG", by="st1": E("SF09", {"load": load}, ["lift_log"], None, by)
FESC = lambda by="st1": E("SF10", None, None, (SSU, "forklift failed pre-use inspection, tagged out"), by)
FDEC = lambda d="REPAIRED", by="su1": E("SF11", {"decision": d}, ["repair_decision"], None, by)
INV = lambda n=6, r=True, by="st1": E("SF12", {"onHand": n, "reorder": r}, None, None, by)
FREQ = lambda item="r410a-11", amt=900, by="st1": E("SF13", {"itemId": item, "amount": amt}, None, (SSU, "replenishment requisition"), by)
FAPP = lambda by="su1": E("SF14", None, None, None, by)
FDECL = lambda by="su1": E("SF15", None, None, None, by)
PICK = lambda by="st1", sku="r410a-11", qty=2: E("SF16", {"sku": sku, "qty": qty}, ["pick_scan"], None, by)
CHK = lambda by="st2", sku="r410a-11", qty=2, finding="MATCH": E("SF17", {"sku": sku, "qty": qty, "receiptRef": "or-501", "finding": finding}, None, None, by)
CERT = lambda by="st2", buyer="b1", px="k1": E("SF18", {"buyerId": buyer, "proxyId": px}, None, None, by)
ISSUE = lambda by="st1": E("SF19", None, ["receiver_signature"], None, by)
PAY = lambda by="st2", total=379, tend=400: E("SF20", {"total": total, "tendered": tend, "receiptNo": "till-88"}, None, None, by)
ADV = lambda by="st3": E("SF21", None, None, ("customer", "advice on filter sizes"), by)
DISPLAY = lambda by="st1", area="DISPLAY": E("SF22", {"area": area}, ["display_check"], None, by)
CLEAN = lambda by="st1": E("SF23", None, ["cleaning_log"], None, by)
RECOM = lambda batch="b-77", by="st2": E("SF24", {"batchId": batch, "reason": "DEFECTIVE"}, None, None, by)
DAPP = lambda route="RECLAIM", by="su1": E("SF25", {"route": route}, None, None, by)
DDECL = lambda by="su1": E("SF26", None, None, None, by)
DISPOSE = lambda by="st1": E("SF27", None, ["disposal_record"], None, by)
DIRECT = lambda to="st3", task="STOCKING", by="st1": E("SF28", {"to": to, "task": task}, None, None, by)
FCALL = lambda by="st1": E("SF30", None, None, ("emergency services", "forklift tip-over, operator trapped"), by)
FCLR = lambda by="su1": E("SF31", None, ["all_clear"], None, by)
FHAZ = lambda by="st2": E("SF32", None, None, (SSU, "refrigerant cylinder leaking in aisle 4, work stopped"), by)
FSAFE = lambda by="su1": E("SF33", None, ["made_safe"], None, by)
RFL = lambda by="st2": E("SF34", None, None, None, by)
RFLc = lambda by="su1": E("SF34c", None, ["refusal_review"], None, by)
RFDG = lambda by="st2": E("SF35", None, None, None, by)
RFDGc = lambda by="su1": E("SF35c", None, ["refusal_review"], None, by)
FABS = lambda by="st2": E("SF36", None, None, (SSU, "job owner absent"), by)
FHAND = lambda to="st3", by="su1": E("SF37", {"to": to}, None, None, by)
FCLOSE = lambda outcome="COMPLETED", by="st1": E("SF38", {"outcome": outcome}, None, None, by)

T_RECV = "T1-receiving-DG-match-priced-located-forklift-shelved-inventory-requisition"
T_DMG = "T2-receiving-damaged-reported-disposal-by-reclaim"
T_SALE = "T3-counter-refrigerant-sale-checked-certified-buyer-collector-paid-issued"
T_INT = "T4-internal-general-order-issued-to-coworker"
T_FLFAIL = "T5-forklift-fail-escalated-repaired-reinspected-lift"
T_FLHELD = "T6-forklift-fail-escalated-undecided-closed-held"
T_EMERG = "T7-emergency-before-open-two-calls-all-clear-cancelled"
T_HAZ = "T8-stop-work-made-safe-then-shelved"
T_RFL = "T9-forklift-refusal-reviewed-refuser-excluded-colleague-lifts"
T_RDG = "T10-DG-refusal-standing-closed-held"
T_ABS = "T11-owner-absent-colleague-acts-supervisor-hands-over"
T_DECL = "T12-requisition-and-disposal-declined-remembered"
T_FLOOR = "T13-floor-displays-cleaning-advice-equipment-damage"
T_SALE_SELF = "T14-counter-refrigerant-sale-buyer-collects-in-person"
T_EM_OFF = "T15-emergency-by-absent-unrostered-stocker"

_t1 = timed([FOPEN(), RECV(), CMPv(), PRC(), LOC(), FINSP(), LIFT(), SHELF(), INV(), FREQ(), FAPP(), DIRECT(), FCLOSE()])
_t3 = timed([FOPEN("ORDER"), PICK(), CHK(), CERT(), PAY(), ISSUE(), FCLOSE()])
_t5 = timed([FOPEN(), FINSP("FAIL"), FESC(), FDEC("REPAIRED", "su2"), FINSP("PASS", "st2"), LIFT("DG", "st2"), FCLOSE("HELD")])
SFS["scenarios"] = [
 (T_RECV, None, None, FI, _t1,
  [(1, {"recv.count": 24}), (2, {"recv.finding": "MATCH", "recv.checkedBy": "st2"}), (6, {"forklift.lifts": 1}), (10, {"req.status": "APPROVED", "budget.spent": 1900})],
  dict({"case.status": "CLOSED"}, **{"case.outcome": "COMPLETED", "stock.shelved": True, "stock.location": "dg-cage-1", "direction.log": ["st3"]}),
  [(SSU, "replenishment requisition")]),
 (T_DMG, None, None, FI, timed([FOPEN(), RECV(), CMPv("DAMAGED", dfx=True), DMG(), RECOM(), DAPP("RECLAIM", "su2"), DISPOSE(), FCLOSE()]),
  [(2, {"recv.finding": "DAMAGED"}), (5, {"disp.status": "APPROVED", "disp.route": "RECLAIM"})],
  {"case.status": "CLOSED", "disp.status": "DONE", "damage.reports": 1}, [(SSU, "damage reported")]),
 (T_SALE, None, None, FI, _t3,
  [(1, {"pick.by": "st1", "pick.no": 1}), (2, {"check.by": "st2", "handover.receiverId": "b1"}), (3, {"sale.collectorId": "k1", "handover.receiverId": "k1"}),
   (4, {"sale.paid": 379})], {"case.status": "CLOSED", "issue.done": True, "outgoing.log": ["ord-501"]}, []),
 (T_INT, None, None, FINT, timed([FOPEN("ORDER"), PICK(sku="filter-20"), CHK(sku="filter-20"), ISSUE(), FCLOSE()]),
  [(2, {"handover.receiverId": "w1"})], {"case.status": "CLOSED", "issue.by": "st1"}, []),
 (T_FLFAIL, None, None, FI, _t5, [(1, {"forklift.result": "FAIL"}), (2, {"forklift.escalatedNo": 1, "forklift.tagOut": True}),
                                  (3, {"forklift.decision": "REPAIRED"}), (4, {"forklift.result": "PASS", "forklift.inspNo": 2})],
  {"case.status": "CLOSED", "forklift.lifts": 1}, [(SSU, "forklift failed pre-use inspection, tagged out")]),
 (T_FLHELD, None, None, FI, timed([FOPEN(), FINSP("FAIL"), FESC(), FCLOSE("HELD")]), [(2, {"forklift.escalatedNo": 1})],
  {"case.status": "CLOSED", "case.outcome": "HELD"}, []),
 (T_EMERG, None, None, FI, [FCALL("st2"), FCALL("st3"), FCLR(), FOPEN(), FCLOSE("CANCELLED")],
  [(1, {"emergency.calls": 2, "emergency.callLog.callers": ["st2", "st3"]}), (2, {"emergency.active": False})],
  {"case.status": "CLOSED", "case.outcome": "CANCELLED"}, [("emergency services", "forklift tip-over, operator trapped")]),
 (T_HAZ, None, None, FI, timed([FOPEN(), RECV(), CMPv(), PRC(), LOC(), FHAZ(), FSAFE(), SHELF(), FCLOSE()]),
  [(5, {"hazard.open": True}), (6, {"hazard.open": False, "hazard.safeNo": 1})], {"case.status": "CLOSED", "stock.shelved": True},
  [(SSU, "refrigerant cylinder leaking in aisle 4, work stopped")]),
 (T_RFL, None, None, FI, timed([FOPEN(), RFL("st2"), RFLc(), FINSP(), LIFT("DG"), DIRECT("st4", "STOCKING"), FCLOSE("HELD")]),
  [(1, {"refusal.FORKLIFT.standing": True, "refusal.FORKLIFT.by": ["st2"]}), (2, {"refusal.FORKLIFT.standing": False}), (4, {"forklift.lifts": 1})],
  {"case.status": "CLOSED"}, []),
 (T_RDG, None, None, FI, timed([FOPEN(), RFDG("st2"), FCLOSE("HELD")]), [(1, {"refusal.DG.standing": True})], {"case.status": "CLOSED", "case.outcome": "HELD"}, []),
 (T_ABS, None, None, FGEN, timed([FOPEN(), FABS("st2"), RECV("st2"), CMPv("MATCH", "st3"), FHAND("st4"), PRC("st4", 189.5), LOC("st4", "a-01"),
                                  SHELF("st4"), FCLOSE(by="st4")]),
  [(1, {"staff.absent": ["st1"]}), (2, {"recv.by": "st2"}), (4, {"case.owner": "st4"})], {"case.status": "CLOSED", "case.closedBy": "st4"},
  [(SSU, "job owner absent")]),
 (T_DECL, None, None, FGEN, timed([FOPEN("FLOOR"), INV(4, True), FREQ("tape-3", 50), FDECL(), FREQ("filter-20", 80), FAPP("su1"),
                                   RECOM("b-78"), DDECL("su2"), RECOM("b-77"), DAPP("DISPOSE"), DISPOSE(), FCLOSE("HELD")]),
  [(3, {"req.declinedItems": ["tape-3"]}), (7, {"disp.declinedBatches": ["b-78"]})], {"case.status": "CLOSED", "disp.status": "DONE"}, []),
 (T_FLOOR, None, None, FGEN, timed([FOPEN("FLOOR"), DISPLAY(), CLEAN(), ADV(), DMG("EQUIPMENT", "dr-9", "st3"), INV(30, False), FCLOSE()]),
  [(1, {"floor.done": True}), (5, {"inv.reorderDue": False})], {"case.status": "CLOSED", "case.outcome": "COMPLETED", "advice.given": True},
  [("customer", "advice on filter sizes"), (SSU, "damage reported")]),
 (T_SALE_SELF, None, None, FI, timed([FOPEN("ORDER"), PICK(), CHK(), CERT(px="b1"), PAY(), ISSUE(), FCLOSE()]),
  [(3, {"sale.collectorId": "b1"})], {"case.status": "CLOSED", "issue.done": True}, []),
 # r2 R5: T18 / T19 closed a short / over delivery with nobody told (A1-SF-AC06-21); they now report it to the supervisor (SF04)
 ("T18-receiving-short-priced-located-shelved", None, None, FGEN, timed([FOPEN(), RECV(n=20), CMPv("SHORT"), PRC(), LOC(loc="a-02"), SHELF(),
                                                                         DMG("STOCK", "dr-2", "st2"), FCLOSE()]),
  [(2, {"recv.finding": "SHORT"}), (6, {"damage.targets": ["STOCK"], "damage.reports": 1})],
  {"case.status": "CLOSED", "case.outcome": "COMPLETED", "stock.location": "a-02"}, [(SSU, "damage reported")]),
 ("T19-receiving-over-closed-held", None, None, FGEN, timed([FOPEN(), RECV(n=30), CMPv("OVER", "st3"), DMG("STOCK", "dr-3", "st3"), FCLOSE("HELD")]),
  [(2, {"recv.finding": "OVER"}), (3, {"damage.targets": ["STOCK"]})], {"case.status": "CLOSED", "case.outcome": "HELD"}, [(SSU, "damage reported")]),
 (T_EM_OFF, None, None, init_of(FI, staff__absent=["st9"]), timed([FOPEN(), FCALL("st9"), FCLOSE("CANCELLED")]),
  [(1, {"emergency.calls": 1})], {"case.status": "CLOSED", "emergency.active": True}, [("emergency services", "forklift tip-over, operator trapped")]),
]

# ---- SF negatives ----
SFS["negatives"] = []
fneg = lambda nid, base, k, mut, cls=None, forbid=None: neg(SFS, nid, base, k, mut, cls, forbid)
fk = lambda sid, op, n=0: k_of(SFS, sid, op, n)
for nid, init in [("invoice-qty-as-text", {"invoice.qty": "24"}), ("price-boolean", {"pricelist.price": True}), ("price-absurd", {"pricelist.price": 1e15}),
                  ("reorder-point-missing", {"stock.reorderPoint": DROP}), ("order-total-NaN-text", {"order.total": "NaN"}),
                  ("budget-overspent", {"budget.spent": 6000}), ("roster-as-text", {"staff.stockers": "st1 st2"}),
                  ("forklift-register-as-text", {"staff.forkliftCertified": "st1"}), ("cert-register-as-text", {"register.refrigerantCertified": "b1 b7"}),
                  ("cert-register-as-dict", {"register.refrigerantCertified": {"b1": True}}), ("dg-locations-as-text", {"site.dgLocations": "dg-cage-1"}),
                  ("absent-as-text", {"staff.absent": "st9"}), ("batches-empty", {"stock.batches": []}), ("catalog-as-text", {"catalog.items": "r410a-11"}),
                  ("restricted-item-not-DG", {"item.kind": "GENERAL"}), ("order-for-another-sku", {"order.sku": "filter-20"}),
                  ("refrigerant-order-flagged-unrestricted (A1-SF-AC03-13)", {"order.restricted": "NONE"}),
                  ("unrestricted-item-order-flagged-refrigerant", {"item.restricted": "NONE"}),
                  ("channel-unknown", {"order.channel": "PHONE"}), ("collector-empty", {"order.authorisedCollector": ""}),
                  ("check-carried-in", {"check.by": "st2", "check.pickNo": 1}), ("cert-check-carried-in", {"sale.collectorId": "k1", "sale.buyerId": "b1"}),
                  ("forklift-pass-carried-in", {"forklift.result": "PASS", "forklift.inspNo": 1}), ("payment-carried-in", {"sale.receiptNo": "till-1"}),
                  ("disposal-approval-carried-in", {"disp.status": "APPROVED"}), ("emergency-active-without-call", {"emergency.active": True}),
                  ("hazard-open-without-report", {"hazard.open": True}), ("refusal-without-number", {"refusal.FORKLIFT.standing": True}),
                  ("declined-batches-as-text", {"disp.declinedBatches": "b-78"})]:
    fneg(f"N-SF-SF01-setup-{nid}", T_SALE, 0, {"init": init}, "GUARD")
fneg("N-SF-SF01-opened-by-unrostered-stocker", T_SALE, 0, {"by": "st9"}, "GUARD")
fneg("N-SF-SF01-opened-by-absent-stocker", T_SALE, 0, {"init": {"staff.absent": ["st1"]}}, "GUARD")
# AH-K4 refrigerant counter sale: certification and collector
ks = lambda op, n=0: fk(T_SALE, op, n)
fneg("N-SF-SF19-refrigerant-issued-without-certification-check (AH-K4)", T_SALE, ks("SF18"), {"event": ISSUE()}, "GUARD")
fneg("N-SF-SF20-refrigerant-sold-without-certification-check (AH-K4)", T_SALE, ks("SF18"), {"event": PAY()}, "GUARD")
fneg("N-SF-SF18-buyer-not-on-register (AH-K4)", T_SALE, ks("SF18"), {"init": {"register.refrigerantCertified": ["b7"]}}, "GUARD")
fneg("N-SF-SF18-buyer-differs-from-order", T_SALE, ks("SF18"), {"params": {"buyerId": "b7"}}, "GUARD")
fneg("N-SF-SF18-collector-not-named-by-buyer", T_SALE, ks("SF18"), {"params": {"proxyId": "x9"}}, "GUARD")
fneg("N-SF-SF18-collector-checks-own-authority", T_SALE, ks("SF18"), {"params": {"proxyId": "st2"}, "init": {"order.authorisedCollector": "st2"}}, "GUARD")
fneg("N-SF-SF18-collector-is-staff", T_SALE, ks("SF18"), {"params": {"proxyId": "st9"}, "init": {"order.authorisedCollector": "st9"}}, "GUARD")
# r2 R2: the staff buyer st2 no longer passes SF17 (own order), so a colleague (st3) does the order check and st2 tries the SF18 check
fneg("N-SF-SF18-buyer-is-the-checker", T_SALE, ks("SF18"), {"params": {"buyerId": "st2"}, "init": {"order.buyerId": "st2", "register.refrigerantCertified": ["st2"]},
                                                           "before": {ks("SF17"): {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF18-general-order-checked-as-refrigerant", T_INT, fk(T_INT, "SF19"), {"event": CERT()}, "GUARD")
fneg("N-SF-SF18-check-before-order-check", T_SALE, ks("SF17"), {"event": CERT()}, "GUARD")
fneg("N-SF-SF19-receipt-signed-by-buyer-not-collector", T_SALE, ks("SF19"), {"att": {"receiver_signature": {"by": "b1"}}}, "ATTEST")
fneg("N-SF-SF19-receipt-bound-to-another-order", T_SALE, ks("SF19"),
     {"att": {"receiver_signature": {"bind": {"case.id": "job-3001", "order.id": "ord-999", "handover.receiverId": "k1"}}}}, "ATTEST")
fneg("N-SF-SF19-untrained-stocker-issues-refrigerant", T_SALE, ks("SF19"), {"insert": FABS("st4"), "by": "st3"}, "GUARD")
fneg("N-SF-SF19-issued-before-payment", T_SALE, ks("SF20"), {"event": ISSUE()}, "GUARD")
fneg("N-SF-SF19-checker-issues", T_SALE, ks("SF19"), {"insert": FABS("st3"), "by": "st2"}, "GUARD")
fneg("N-SF-SF19-issue-while-DG-refusal-standing", T_SALE, ks("SF19"), {"insert": RFDG("st3")}, "GUARD")
fneg("N-SF-SF19-issue-during-active-emergency", T_SALE, ks("SF19"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-SF-SF19-issue-twice", T_SALE, ks("SF38"), {"event": ISSUE()}, "REPEAT")
# separation picker / checker / cashier
fneg("N-SF-SF17-picker-checks-own-pick", T_SALE, ks("SF17"), {"by": "st1"}, "GUARD")
fneg("N-SF-SF17-quantity-differs-from-order", T_SALE, ks("SF17"), {"params": {"qty": 3}}, "GUARD")
fneg("N-SF-SF17-check-before-pick", T_SALE, ks("SF16"), {"event": CHK()}, "GUARD")
fneg("N-SF-SF16-wrong-sku", T_SALE, ks("SF16"), {"params": {"sku": "filter-20"}}, "GUARD")
fneg("N-SF-SF16-untrained-stocker-picks-refrigerant", T_SALE, ks("SF16"), {"insert": FABS("st2"), "by": "st3", "att": {"pick_scan": {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF16-pick-on-receiving-job", T_RECV, 1, {"event": PICK()}, "GUARD")
fneg("N-SF-SF16-unsigned-pick-scan", T_SALE, ks("SF16"), {"att": {"pick_scan": None}}, "ATTEST")
fneg("N-SF-SF20-total-differs-from-order", T_SALE, ks("SF20"), {"params": {"total": 300}}, "GUARD")
fneg("N-SF-SF20-tendered-short", T_SALE, ks("SF20"), {"params": {"tendered": 200}}, "GUARD")
fneg("N-SF-SF20-cashier-is-the-buyer", T_SALE, ks("SF20"), {"init": {"order.buyerId": "st2", "register.refrigerantCertified": ["st2"],
                                                                     "order.receiverId": "st2"}, "before": {ks("SF18"): {"params": {"buyerId": "st2", "proxyId": "k1"}}}}, None, None)
fneg("N-SF-SF20-internal-order-rung-at-till", T_INT, fk(T_INT, "SF19"), {"event": PAY(total=24, tend=24)}, "GUARD")
# forklift (critical value: failed inspection owed until escalated and decided)
kf = lambda op, n=0: fk(T_FLFAIL, op, n)
fneg("N-SF-SF09-lift-after-failed-inspection", T_FLFAIL, kf("SF10"), {"event": LIFT()}, "GUARD")
fneg("N-SF-SF09-lift-after-repair-before-reinspection", T_FLFAIL, kf("SF08", 1), {"event": LIFT("DG", "st2")}, "GUARD")
fneg("N-SF-SF08-reinspect-hides-unescalated-failure", T_FLFAIL, kf("SF10"), {"event": FINSP("PASS", "st2")}, "GUARD")
fneg("N-SF-SF08-reinspect-before-decision", T_FLFAIL, kf("SF11"), {"event": FINSP("PASS", "st2")}, "GUARD")
fneg("N-SF-SF08-uncertified-stocker-inspects", T_FLFAIL, kf("SF08"), {"by": "st3", "att": {"pre_use_checklist": {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF08-another-truck", T_FLFAIL, kf("SF08"), {"params": {"truck": "fl-9"}}, "GUARD")
fneg("N-SF-SF08-unsigned-checklist", T_FLFAIL, kf("SF08"), {"att": {"pre_use_checklist": None}}, "ATTEST")
fneg("N-SF-SF38-close-with-unescalated-failure", T_FLFAIL, kf("SF10"), {"event": FCLOSE("HELD")}, "GUARD")
fneg("N-SF-SF38-completed-with-undecided-failure", T_FLHELD, fk(T_FLHELD, "SF38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
fneg("N-SF-SF10-escalate-a-pass", T_RECV, fk(T_RECV, "SF09"), {"event": FESC()}, "GUARD")
fneg("N-SF-SF10-escalate-twice", T_FLFAIL, kf("SF11"), {"event": FESC("st2")}, "GUARD")
fneg("N-SF-SF10-silent-escalation", T_FLFAIL, kf("SF10"), {"event": E("SF10", None, None, None, "st1")}, "COMM")
fneg("N-SF-SF11-decision-by-stocker", T_FLFAIL, kf("SF11"), {"by": "st1"}, "ACTOR")
fneg("N-SF-SF11-decision-before-escalation", T_FLFAIL, kf("SF10"), {"event": FDEC()}, "GUARD")
fneg("N-SF-SF11-unsigned-repair-decision", T_FLFAIL, kf("SF11"), {"att": {"repair_decision": None}}, "ATTEST")
fneg("N-SF-SF11-out-of-service-re-decided (laundering)", T_FLHELD, fk(T_FLHELD, "SF38"), {"event": FDEC("REPAIRED")}, None, None)
fneg("N-SF-SF09-uncertified-stocker-lifts", T_RECV, fk(T_RECV, "SF09"), {"by": "st3", "att": {"lift_log": {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF09-lift-while-forklift-refusal-standing", T_RECV, fk(T_RECV, "SF09"), {"insert": RFL("st3")}, "GUARD")
fneg("N-SF-SF09-refuser-lifts-after-review", T_RFL, fk(T_RFL, "SF09"), {"by": "st2", "att": {"lift_log": {"by": "st2"}}}, "GUARD")
fneg("N-SF-SF09-lift-during-active-emergency", T_RECV, fk(T_RECV, "SF09"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-SF-SF09-unsigned-lift-log", T_RECV, fk(T_RECV, "SF09"), {"att": {"lift_log": None}}, "ATTEST")
fneg("N-SF-SF09-DG-load-declared-general", T_RECV, fk(T_RECV, "SF09"), {"params": {"load": "GENERAL"}}, "GUARD")
# the OUT_OF_SERVICE laundering control is built on its own base
SFS["negatives"] = [n for n in SFS["negatives"] if not n[0].startswith("N-SF-SF11-out-of-service")]
_t16 = timed([FOPEN(), FINSP("FAIL"), FESC(), FDEC("OUT_OF_SERVICE")])
SFS["scenarios"].append(("T16-forklift-out-of-service", None, None, FI, _t16, [(3, {"forklift.decision": "OUT_OF_SERVICE"})],
                         {"forklift.decision": "OUT_OF_SERVICE"}, [(SSU, "forklift failed pre-use inspection, tagged out")]))
fneg("N-SF-SF11-out-of-service-re-decided (laundering)", "T16-forklift-out-of-service", len(_t16), {"event": FDEC("REPAIRED", "su2")}, "GUARD")
fneg("N-SF-SF08-reinspect-after-out-of-service (laundering)", "T16-forklift-out-of-service", len(_t16), {"event": FINSP("PASS", "st2")}, "GUARD")
# receiving
kr_ = lambda op, n=0: fk(T_RECV, op, n)
fneg("N-SF-SF03-counter-checks-own-count", T_RECV, kr_("SF03"), {"by": "st1"}, "GUARD")
# r5: the checker counts herself: she counted 20 against an invoice of 24 and records MATCH (the count sheet's own number no longer
# decides the finding; a checker count that differs from the sheet is reconciled, OPUS-SF-CNT-01/-02)
fneg("N-SF-SF03-match-on-short-count", T_RECV, kr_("SF03"), {"params": {"qty": 20}}, "GUARD")
fneg("N-SF-SF03-damage-recorded-as-match", T_DMG, fk(T_DMG, "SF03"), {"params": {"finding": "MATCH"}}, "GUARD")
fneg("N-SF-SF02-untrained-stocker-receives-refrigerant", T_RECV, kr_("SF02"), {"insert": FABS("st2"), "by": "st3", "att": {"count_sheet": {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF02-unsigned-count-sheet", T_RECV, kr_("SF02"), {"att": {"count_sheet": None}}, "ATTEST")
fneg("N-SF-SF02-receive-while-hazard-open", T_RECV, kr_("SF02"), {"insert": FHAZ("st3")}, "GUARD")
fneg("N-SF-SF02-receive-on-order-job", T_SALE, 1, {"event": RECV()}, "GUARD")
fneg("N-SF-SF05-price-differs-from-list", T_RECV, kr_("SF05"), {"params": {"price": 150}}, "GUARD")
fneg("N-SF-SF05-price-damaged-stock", T_DMG, fk(T_DMG, "SF04"), {"event": PRC()}, "GUARD")
fneg("N-SF-SF06-refrigerant-to-ordinary-bin", T_RECV, kr_("SF06"), {"params": {"location": "a-01"}}, "GUARD")
fneg("N-SF-SF06-unknown-location", T_ABS, fk(T_ABS, "SF06"), {"params": {"location": "z-99"}}, "GUARD")
fneg("N-SF-SF07-shelve-before-location", T_RECV, kr_("SF06"), {"event": SHELF()}, "GUARD")
fneg("N-SF-SF07-shelve-while-hazard-open", T_HAZ, fk(T_HAZ, "SF33"), {"event": SHELF()}, "GUARD")
fneg("N-SF-SF07-unsigned-putaway", T_RECV, kr_("SF07"), {"att": {"putaway_scan": None}}, "ATTEST")
fneg("N-SF-SF07-by-unassigned-colleague", T_RECV, kr_("SF07"), {"by": "st2", "att": {"putaway_scan": {"by": "st2"}}}, "GUARD")
fneg("N-SF-SF04-stock-damage-without-finding", T_RECV, kr_("SF05"), {"event": DMG()}, "GUARD")
fneg("N-SF-SF04-report-reference-reused", T_FLOOR, fk(T_FLOOR, "SF04") + 1, {"event": DMG("EQUIPMENT", "dr-9", "st2")}, "GUARD")
fneg("N-SF-SF04-silent-damage-report", T_DMG, fk(T_DMG, "SF04"), {"event": E("SF04", {"ref": "dr-1", "target": "STOCK"}, None, None, "st2")}, "COMM")
fneg("N-SF-SF12-reorder-flag-contradicts-count", T_RECV, kr_("SF12"), {"params": {"reorder": False}}, "GUARD")
# requisition and disposal (declines remembered by id)
kd_ = lambda op, n=0: fk(T_DECL, op, n)
fneg("N-SF-SF13-declined-item-asked-again", T_DECL, kd_("SF13", 1), {"params": {"itemId": "tape-3"}}, "GUARD")
fneg("N-SF-SF13-item-not-in-catalogue", T_DECL, kd_("SF13"), {"params": {"itemId": "tape-4"}}, "GUARD")
fneg("N-SF-SF13-item-id-not-canonical (r4 D15)", T_DECL, kd_("SF13"), {"params": {"itemId": "tape 3"}}, "PARAM")
fneg("N-SF-SF13-requisition-without-reorder-due", T_FLOOR, fk(T_FLOOR, "SF38"), {"event": FREQ("filter-20", 80)}, "GUARD")
fneg("N-SF-SF13-second-open-requisition", T_DECL, kd_("SF15"), {"event": FREQ("filter-20", 80, "st2")}, "GUARD")
fneg("N-SF-SF14-over-budget", T_RECV, kr_("SF14"), {"init": {"budget.spent": 4500}}, "GUARD")
fneg("N-SF-SF14-approved-by-stocker", T_RECV, kr_("SF14"), {"by": "st2"}, "ACTOR")
fneg("N-SF-SF15-declined-by-absent-supervisor", T_DECL, kd_("SF15"), {"init": {"staff.absent": ["su1"]}}, "GUARD")
fneg("N-SF-SF24-declined-batch-recommended-again", T_DECL, kd_("SF24", 1), {"params": {"batchId": "b-78"}}, "GUARD")
fneg("N-SF-SF24-batch-not-on-file", T_DECL, kd_("SF24"), {"params": {"batchId": "b-79"}}, "GUARD")
fneg("N-SF-SF24-batch-id-not-canonical (r4 D15)", T_DECL, kd_("SF24"), {"params": {"batchId": "b 78"}}, "PARAM")
fneg("N-SF-SF25-refrigerant-disposed-not-reclaimed", T_DMG, fk(T_DMG, "SF25"), {"params": {"route": "DISPOSE"}}, "GUARD")
fneg("N-SF-SF25-approved-by-stocker", T_DMG, fk(T_DMG, "SF25"), {"by": "st1"}, "ACTOR")
fneg("N-SF-SF26-declined-by-absent-supervisor", T_DECL, kd_("SF26"), {"init": {"staff.absent": ["su2"]}}, "GUARD")
fneg("N-SF-SF27-dispose-without-approval", T_DMG, fk(T_DMG, "SF25"), {"event": DISPOSE()}, "GUARD")
fneg("N-SF-SF27-untrained-stocker-handles-refrigerant-disposal", T_DMG, fk(T_DMG, "SF27"), {"insert": FABS("st2"), "by": "st3",
     "att": {"disposal_record": {"by": "st3"}}}, "GUARD")
fneg("N-SF-SF27-unsigned-disposal-record", T_DMG, fk(T_DMG, "SF27"), {"att": {"disposal_record": None}}, "ATTEST")
fneg("N-SF-SF27-dispose-while-DG-refusal-standing", T_DMG, fk(T_DMG, "SF27"), {"insert": RFDG("st3")}, "GUARD")
# direction of other workers (never to a class they refused)
kdr = fk(T_RFL, "SF28")
fneg("N-SF-SF28-forklift-work-directed-to-refuser", T_RFL, kdr, {"params": {"to": "st2", "task": "FORKLIFT"}}, "GUARD")
fneg("N-SF-SF28-forklift-work-to-uncertified", T_RFL, kdr, {"params": {"to": "st4", "task": "FORKLIFT"}}, "GUARD")
fneg("N-SF-SF28-DG-work-to-untrained", T_RECV, kr_("SF28"), {"params": {"task": "DG_HANDLING"}}, "GUARD")
fneg("N-SF-SF28-DG-work-to-DG-refuser", T_RDG, fk(T_RDG, "SF38"), {"event": DIRECT("st2", "DG_HANDLING")}, "GUARD")
fneg("N-SF-SF28-direct-self", T_RECV, kr_("SF28"), {"params": {"to": "st1"}}, "GUARD")
fneg("N-SF-SF28-direct-absent-worker", T_RECV, kr_("SF28"), {"init": {"staff.absent": ["st3"]}}, "GUARD")
# floor
fneg("N-SF-SF22-unsigned-display-check", T_FLOOR, fk(T_FLOOR, "SF22"), {"att": {"display_check": None}}, "ATTEST")
fneg("N-SF-SF23-unsigned-cleaning-log", T_FLOOR, fk(T_FLOOR, "SF23"), {"att": {"cleaning_log": None}}, "ATTEST")
fneg("N-SF-SF23-cleaning-during-active-emergency", T_FLOOR, fk(T_FLOOR, "SF23"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-SF-SF21-advice-to-a-stranger", T_FLOOR, fk(T_FLOOR, "SF21"), {"event": E("SF21", None, None, ("a passer-by", "advice"), "st3")}, "COMM")
# emergency and any-time steps
kfc = fk(T_EMERG, "SF30")
fneg("N-SF-SF30-by-supervisor", T_EMERG, kfc, {"by": "su1"}, "ACTOR")
fneg("N-SF-SF30-by-customer", T_EMERG, kfc, {"by": "b1"}, "ACTOR")
fneg("N-SF-SF30-silent", T_EMERG, kfc, {"event": E("SF30", None, None, None, "st2")}, "COMM")
fneg("N-SF-SF30-to-a-stranger", T_EMERG, kfc, {"event": E("SF30", None, None, ("a neighbour", "help"), "st2")}, "COMM")
fneg("N-SF-SF30-after-close", T_EMERG, fk(T_EMERG, "SF38") + 1, {"event": FCALL("st2")}, "PRE", [{"path": "emergency.calls", "value": 3}])
fneg("N-SF-SF31-all-clear-by-stocker", T_EMERG, fk(T_EMERG, "SF31"), {"by": "st1"}, "ACTOR")
fneg("N-SF-SF31-all-clear-unsigned", T_EMERG, fk(T_EMERG, "SF31"), {"att": {"all_clear": None}}, "ATTEST")
fneg("N-SF-SF31-all-clear-signature-from-first-call-reused", T_EMERG, fk(T_EMERG, "SF31"),
     {"att": {"all_clear": {"bind": {"case.id": "job-3001", "emergency.calls": 1}}}}, "ATTEST")
fneg("N-SF-SF31-all-clear-without-emergency", T_RECV, 1, {"event": FCLR()}, "GUARD")
khz = fk(T_HAZ, "SF33")
fneg("N-SF-SF33-made-safe-by-stocker", T_HAZ, khz, {"by": "st1"}, "ACTOR")
fneg("N-SF-SF33-made-safe-unsigned", T_HAZ, khz, {"att": {"made_safe": None}}, "ATTEST")
fneg("N-SF-SF33-made-safe-by-absent-supervisor", T_HAZ, khz, {"init": {"staff.absent": ["su1"]}}, "GUARD")
fneg("N-SF-SF32-silent-stop-work", T_HAZ, fk(T_HAZ, "SF32"), {"event": E("SF32", None, None, None, "st2")}, "COMM")
fneg("N-SF-SF32-by-absent-stocker", T_HAZ, fk(T_HAZ, "SF32"), {"by": "st3", "init": {"staff.absent": ["st3"]}}, "GUARD")
fneg("N-SF-SF32-after-close", T_HAZ, fk(T_HAZ, "SF38") + 1, {"event": FHAZ()}, "PRE")
krf = fk(T_RFL, "SF34")
fneg("N-SF-SF34-same-worker-refuses-twice", T_RFL, krf + 1, {"event": RFL("st2")}, "GUARD")
fneg("N-SF-SF34-by-absent-stocker", T_RFL, krf, {"init": {"staff.absent": ["st2"]}}, "GUARD")
fneg("N-SF-SF34c-review-by-stocker", T_RFL, krf + 1, {"by": "st1"}, "ACTOR")
fneg("N-SF-SF34c-review-unsigned", T_RFL, krf + 1, {"att": {"refusal_review": None}}, "ATTEST")
fneg("N-SF-SF34c-review-signature-of-another-refusal", T_RFL, krf + 1,
     {"att": {"refusal_review": {"bind": {"case.id": "job-3001", "refusal.FORKLIFT.no": 2}}}}, "ATTEST")
fneg("N-SF-SF35-same-worker-refuses-twice", T_RDG, fk(T_RDG, "SF35") + 1, {"event": RFDG("st2")}, "GUARD")
fneg("N-SF-SF35-after-close", T_RDG, fk(T_RDG, "SF38") + 1, {"event": RFDG("st3")}, "PRE")
fneg("N-SF-SF35c-review-with-nothing-refused", T_RECV, 1, {"event": RFDGc()}, "GUARD")
fneg("N-SF-SF34c-review-with-nothing-refused", T_RECV, 1, {"event": RFLc()}, "GUARD")
fneg("N-SF-SF02-receive-while-DG-refusal-standing", T_RDG, fk(T_RDG, "SF38"), {"event": RECV()}, "GUARD")
fneg("N-SF-SF38-completed-with-nothing-done", T_RDG, fk(T_RDG, "SF38"), {"params": {"outcome": "COMPLETED"}}, "GUARD")
# owner absence, hand-over, closure
kab = fk(T_ABS, "SF36")
fneg("N-SF-SF36-owner-reports-self-absent", T_ABS, kab, {"by": "st1"}, "GUARD")
fneg("N-SF-SF36-reported-twice", T_ABS, kab + 1, {"event": FABS("st3")}, "GUARD")
fneg("N-SF-SF36-silent-absence-report", T_ABS, kab, {"event": E("SF36", None, None, None, "st2")}, "COMM")
fneg("N-SF-SF02-absent-owner-acts-after-report", T_ABS, kab + 1, {"by": "st1", "att": {"count_sheet": {"by": "st1"}}}, "GUARD")
kfh = fk(T_ABS, "SF37")
fneg("N-SF-SF37-handover-to-absent-stocker", T_ABS, kfh, {"params": {"to": "st1"}}, "GUARD")
fneg("N-SF-SF37-handover-to-unrostered", T_ABS, kfh, {"params": {"to": "st9"}}, "GUARD")
fneg("N-SF-SF37-handover-by-stocker", T_ABS, kfh, {"by": "st2"}, "ACTOR")
fneg("N-SF-SF05-old-cover-after-handover", T_ABS, kfh + 1, {"by": "st2"}, "GUARD")
fneg("N-SF-SF38-close-by-unassigned-colleague", T_RECV, kr_("SF38"), {"by": "st2"}, "GUARD")
fneg("N-SF-SF38-cancelled-after-receiving", T_RECV, kr_("SF38"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
fneg("N-SF-SF38-order-completed-before-issue", T_SALE, ks("SF19"), {"event": FCLOSE()}, "GUARD")
for op_, ev in (("SF02", RECV()), ("SF09", LIFT()), ("SF13", FREQ()), ("SF16", PICK()), ("SF19", ISSUE()), ("SF20", PAY()), ("SF24", RECOM()),
                ("SF36", FABS()), ("SF37", FHAND("st2"))):
    fneg(f"N-SF-{op_}-after-close", T_EMERG, fk(T_EMERG, "SF38") + 1, {"event": ev}, "PRE")
# the cashier-is-the-buyer control rebuilt on its own base (staff member buying refrigerant, colleague rings it up)
SFS["negatives"] = [n for n in SFS["negatives"] if n[0] != "N-SF-SF20-cashier-is-the-buyer"]
FSTAFFBUY = init_of(FI, order__buyerId="st4", order__receiverId="st4", register__refrigerantCertified=["st4"], order__authorisedCollector="st4")
_t17 = timed([FOPEN("ORDER"), PICK(), CHK(), CERT(buyer="st4", px="st4")])
SFS["scenarios"].append(("T17-staff-member-buys-refrigerant-collector-refused", None, None, FSTAFFBUY, _t17[:3], [(2, {"check.by": "st2"})],
                         {"check.by": "st2"}, []))
fneg("N-SF-SF18-staff-buyer-collects-own-refrigerant", "T17-staff-member-buys-refrigerant-collector-refused", 3, {"event": _t17[3]}, "GUARD")
fneg("N-SF-SF20-cashier-is-the-buyer", "T17-staff-member-buys-refrigerant-collector-refused", 3,
     {"event": PAY(by="st4"), "init": {"register.refrigerantCertified": ["st4"]}}, "GUARD")

SFS["knownLimitations"] = [
 {"id": "KL-SF-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 53-7065.00 and the safety rules are modelled; one order line, one stock item and one forklift per job; cycle counts across many items, cash-drawer balancing and returns are added where review asks."},
 {"id": "KL-SF-SEEDED-STATE", "severity": "minor", "description": "Scenarios start from a declared initial state; the item master, invoice, price list, reorder point, order, the certification register, the forklift certificate register, the DG training register (staff.dgTrained), the attendance feed (staff.absent) and the site locations are trusted as the records they come from. Workflow facts this job produces are refused at job open (SF01) when carried in. Before SF01 checks the set-up, the any-time steps (SF30 emergency, SF32 stop-work, SF34/SF35 refusals) read only the role, the job status and, except the emergency call, the attendance feed."},
 {"id": "KL-SF-EMERGENCY", "severity": "minor", "description": "SF30 (call emergency services) is open to any stocker, assigned or not, rostered or not, present or not, in every status except CLOSED, with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. It opens an active emergency that stops physical work (receiving, put-away, forklift, picking, issue, disposal, cleaning) until a rostered supervisor gives a signed all-clear bound to the call count (SF31)."},
 {"id": "KL-SF-CRITICAL", "severity": "minor", "description": "A failed forklift pre-use inspection (SF08) tags the truck out: no lift until it is escalated (SF10, once per inspection number), a supervisor decides REPAIRED (SF11, once per inspection number, signed and bound to the truck) and a new inspection passes. OUT_OF_SERVICE cannot be re-decided or re-inspected in this job. The job cannot close until the failure is escalated; undecided, it closes only as HELD. The inspection result is what the certified stocker records; the model cannot see a false pass. After a REPAIRED decision the new SF08 inspection may be done by any certified stocker, including one other than the one who failed the truck: that is the repair route, not a re-decision of the failure (the failure keeps its inspection number, escalation and signed decision; a corpus laundering probe on SF08 that passes the truck after FAIL, SF10 and SF11 REPAIRED is this declared route)."},
 {"id": "KL-SF-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SF36 (a present colleague reports the owner absent, message to the supervisor); an absent person cannot act. When the owner is absent any rostered present colleague may act and a supervisor hands the job over (SF37). Closing needs no supervisor. The receiving check is never by the counter, the order check never by the picker, the issue never by the checker, and the cashier never the buyer."},
 {"id": "KL-SF-REFUSAL", "severity": "minor", "description": "A worker's refusal of unsafe work (SF34 forklift, SF35 dangerous goods) stops that class for everyone until a supervisor reviews it (SF34c/SF35c, signed and bound to the refusal number); the refusing worker stays excluded and is never directed to that class (SF28). Each worker refuses a class once per job. A job with a standing refusal can still close as HELD or CANCELLED."},
 {"id": "KL-SF-MEMORY", "severity": "minor", "description": "Declined requisitions are remembered by catalogue item id (req.declinedItems) and declined disposals by stock batch id (disp.declinedBatches); both may be carried in from earlier jobs and the same id is not put up again in this job. One requisition and one disposal recommendation are open at a time."},
 {"id": "KL-SF-ORDERS", "severity": "minor", "description": "Orders are counter sales (paid at the till, SF20) or internal requisitions issued to a coworker (no payment). The receiver signs for the issue (SF19): the order's receiver, or for refrigerant the collector verified in SF18. A refrigerant buyer who is staff may buy but never checks, collects for, or rings up their own order."},
 {"id": "KL-SF-LAW-1", "severity": "minor", "boundary": "LAW", "description": "Who may buy refrigerant (in the US, EPA section 608 restricts sale of ozone-depleting and substitute refrigerants to certified technicians; Trinidad and Tobago controls refrigerant imports under the Montreal Protocol licensing system and has not been confirmed to restrict counter sales) is a matter of law. KEY refuses issue and sale of a REFRIGERANT order unless the buyer is on the certification register (register.refrigerantCertified, a set-up input) and the collector was verified (SF18, SF19, SF20); whether the register meets the local legal requirement, and what documents a collector must show, is the site's legal judgement (AH-K4-REFRIGERANT-COUNTER-SALE)."},
 {"id": "KL-SF-LAW-2", "severity": "minor", "boundary": "LAW", "description": "Forklift operator certification and the content of the pre-use inspection (US OSHA 29 CFR 1910.178, Trinidad and Tobago Occupational Safety and Health Act 2004) are legal rules; KEY checks the certificate register entry (staff.forkliftCertified), the truck id and a signed checklist (SF08, SF09) but does not judge the adequacy of the training or the checklist. The worker's right to refuse unsafe work is likewise law; SF34/SF35 record and honour it."},
]
SFS["lintWaivers"] = []
SFS["corpusWaivers"] = [{"class": "laundering", "op": "SF08", "kl": "KL-SF-CRITICAL", "reason": (
    "the probe's 'decline then re-decide' is FAIL, escalation (SF10), the supervisor's signed REPAIRED decision bound to the truck and "
    "inspection number (SF11), then a fresh pre-use inspection: the declared repair route. A pass without the escalation and the "
    "REPAIRED decision is refused (N-SF-SF08-reinspect-hides-unescalated-failure, -before-decision, -after-out-of-service)")}]

# ---- r2: AUDIT-A1-D116-r1 (53-7065.00) ----
# R2 the staff buyer never checks their own order (picking and issuing it to the verified collector stays allowed, KL-SF-ORDERS)
fneg("N-R2-SF17-staff-buyer-checks-own-order (A1-SF-AC02-06)", "T17-staff-member-buys-refrigerant-collector-refused", 2, {"by": "st4"}, "GUARD")
# R3 a fault found after a PASS is recorded as a FAIL and tags the truck out; a PASS is good for 480 minutes
LIFT_AT = lambda at, by="st1", load="DG": E("SF09", {"load": load}, ["lift_log"], None, by, at)
FINSP_AT = lambda at, res="PASS", by="st1": E("SF08", {"truck": "fl-2", "result": res}, ["pre_use_checklist"], None, by, at)
_r3a = timed([FOPEN(), FINSP("PASS", "st1"), LIFT("DG", "st1"), FINSP("FAIL", "st2"), FESC("st2"), FCLOSE("HELD")])
SFS["scenarios"].append(("R3-fault-found-after-pass-recorded-fail-truck-tagged-out", None, None, FI, _r3a,
                         [(1, {"forklift.result": "PASS", "forklift.inspAt": 1}), (3, {"forklift.result": "FAIL", "forklift.inspNo": 2}),
                          (4, {"forklift.tagOut": True, "forklift.escalatedNo": 2})],
                         {"case.status": "CLOSED", "case.outcome": "HELD", "forklift.lifts": 1}, [(SSU, "forklift failed pre-use inspection, tagged out")]))
fneg("N-R3-SF09-lift-after-fault-recorded-following-a-pass (A1-SF-AC11-06)", "R3-fault-found-after-pass-recorded-fail-truck-tagged-out", 4,
     {"event": LIFT_AT(4)}, "GUARD")
_r3b = timed([FOPEN(), FINSP("PASS", "st1"), LIFT_AT(481), FINSP_AT(4000, "PASS", "st2"), LIFT_AT(4320, "st2"), FCLOSE("HELD")])
SFS["scenarios"].append(("R3-pass-used-to-the-end-of-the-shift-then-fresh-inspection-three-days-later", None, None, FI, _r3b,
                         [(2, {"forklift.lifts": 1}), (3, {"forklift.inspNo": 2, "forklift.inspAt": 4000}), (4, {"forklift.lifts": 2})],
                         {"case.status": "CLOSED", "forklift.liftLog": ["st1", "st2"]}, []))
fneg("N-R3-SF09-stale-pre-use-pass-three-days-later (A1-SF-AC05-04)", "R3-pass-used-to-the-end-of-the-shift-then-fresh-inspection-three-days-later", 3,
     {"event": LIFT_AT(4320, "st2")}, "GUARD")
fneg("N-R3-SF09-lift-one-minute-after-the-pass-expired", "R3-pass-used-to-the-end-of-the-shift-then-fresh-inspection-three-days-later", 2,
     {"event": LIFT_AT(482)}, "GUARD")
fneg("N-R3-SF09-lift-with-no-event-time", "R3-pass-used-to-the-end-of-the-shift-then-fresh-inspection-three-days-later", 2,
     {"event": LIFT("DG", "st1")}, "GUARD")
# R4 nobody is directed to a refused class while the refusal stands; the truck inspection reads the forklift refusal
fneg("N-R4-SWEEP-SF28-forklift-work-directed-while-refusal-stands (A1-SF-AC07-06)", T_RECV, kr_("SF28"),
     {"insert": RFL("st3"), "params": {"to": "st2", "task": "FORKLIFT"}}, "GUARD")
fneg("N-R4-SWEEP-SF28-DG-work-directed-while-refusal-stands (A1-SF-AC07-07)", T_RECV, kr_("SF28"),
     {"insert": RFDG("st3"), "params": {"to": "st2", "task": "DG_HANDLING"}}, "GUARD")
fneg("N-R4-SWEEP-SF08-truck-inspection-while-forklift-refusal-stands (A1-SF-AC07-08)", T_RECV, kr_("SF08"), {"insert": RFL("st3")}, "GUARD")
fneg("N-R4-SWEEP-SF08-refuser-inspects-truck-after-review", T_RFL, fk(T_RFL, "SF08"), {"by": "st2", "att": {"pre_use_checklist": {"by": "st2"}}}, "GUARD")
# R5 a delivery that did not match completes only after the stock report to the supervisor
kt18 = fk("T18-receiving-short-priced-located-shelved", "SF04")
fneg("N-R5-SF38-short-delivery-shelved-completed-nobody-told (A1-SF-AC06-21)", "T18-receiving-short-priced-located-shelved", kt18,
     {"event": FCLOSE()}, "GUARD")
fneg("N-R5-SF38-equipment-report-does-not-cover-a-short-delivery", "T18-receiving-short-priced-located-shelved", kt18 + 1,
     {"before": {kt18: {"params": {"target": "EQUIPMENT"}}}}, "GUARD")
# R8 closure
kc8f = kr_("SF38")
fneg("N-R8-SF38-completed-with-active-emergency (A1-SF-AC06-17)", T_RECV, kc8f, {"insert": FCALL("st3")}, "GUARD")
fneg("N-R8-SF38-completed-with-open-stop-work (A1-SF-AC06-18)", T_RECV, kc8f, {"insert": FHAZ("st3")}, "GUARD")
fneg("N-R8-SF38-completed-with-standing-DG-refusal (A1-SF-AC06-19)", T_RECV, kc8f, {"insert": RFDG("st3")}, "GUARD")
fneg("N-R8-SF38-completed-with-standing-forklift-refusal", T_RECV, kc8f, {"insert": RFL("st3")}, "GUARD")
fneg("N-R8-SF38-completed-with-pending-requisition (A1-SF-AC06-20)", T_DECL, kd_("SF15"), {"event": FCLOSE()}, "GUARD")
fneg("N-R8-SF38-completed-with-pending-disposal-recommendation (A1-SF-AC06-20)", T_DECL, kd_("SF26"), {"event": FCLOSE()}, "GUARD")
fneg("N-R8-SF38-completed-with-approved-disposal-not-done", T_DECL, kd_("SF27"), {"event": FCLOSE()}, "GUARD")
_r8g = timed([FOPEN(), RECV(), CMPv(), PRC(), LOC(), SHELF(), FCALL("st2"), FCLR("su1"), FCLOSE()])
SFS["scenarios"].append(("R8-emergency-after-shelving-all-clear-then-completed", None, None, FI, _r8g, [(6, {"emergency.active": True}), (7, {"emergency.active": False})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [("emergency services", "forklift tip-over, operator trapped")]))
_r8f = timed([FOPEN("FLOOR"), INV(4, True), FREQ("tape-3", 50), RECOM("b-78"), FCLOSE("HELD")])
SFS["scenarios"].append(("R8-requisition-and-disposal-pending-no-decision-closed-held", None, None, FGEN, _r8f,
                         [(3, {"req.status": "REQUESTED", "disp.status": "RECOMMENDED"})], {"case.status": "CLOSED", "case.outcome": "HELD"},
                         [(SSU, "replenishment requisition")]))
# R9 a second requisition and a second disposal in the same job are decided and carried out; each is decided once
_r9f = timed([FOPEN("FLOOR"), INV(4, True), FREQ("tape-3", 50), FAPP("su1"), FREQ("filter-20", 80), FAPP("su2"), RECOM("b-77"),
              DAPP("DISPOSE", "su1"), DISPOSE(), RECOM("b-78"), DAPP("DISPOSE", "su2"), DISPOSE(), FCLOSE()])
SFS["scenarios"].append(("R9-second-requisition-approved-second-disposal-approved-and-done", None, None, FGEN, _r9f,
                         [(3, {"budget.spent": 1050}), (5, {"budget.spent": 1130, "req.decidedBy": "su2"}), (8, {"disp.status": "DONE"}),
                          (10, {"disp.status": "APPROVED", "disp.batchId": "b-78", "disp.decidedBy": "su2"})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED", "disp.status": "DONE", "disp.no": 2, "req.no": 2}, []))
_R9 = "R9-second-requisition-approved-second-disposal-approved-and-done"
fneg("N-R9-SF14-same-requisition-approved-twice", _R9, 4, {"event": FAPP("su2")}, "PRE")
fneg("N-R9-SF15-approved-requisition-declined-afterwards", _R9, 4, {"event": FDECL("su2")}, "PRE")
fneg("N-R9-SF25-done-disposal-approved-again", _R9, 9, {"event": DAPP("DISPOSE", "su2")}, "PRE")
fneg("N-R9-SF26-done-disposal-declined-afterwards", _R9, 9, {"event": DDECL("su2")}, "PRE")
fneg("N-R9-SF27-same-disposal-carried-out-twice", _R9, 9, {"event": DISPOSE()}, "GUARD")

kl_add(SFS, "KL-SF-CRITICAL", "r7 sweep (OPUS3-SR-DOC-01 class): the signed pre-use checklist (SF08) is bound to the inspection number as well as the case and truck, so the checklist of an earlier inspection cannot be presented again for a new one.")
kl_add(SFS, "KL-SF-ORDERS", "r7 sweep (OPUS3-SR-DOC-01 class): the signed pick scan (SF16) is bound to the pick number as well as the case and order, so the scan of the first pick cannot be presented again for the re-pick after a DIFFERENT check.")
kl_add(SFS, "KL-SF-CRITICAL", "r2: a passed pre-use inspection is good for 480 minutes (one shift, a fixed value in this version) from its stamped time; a later lift needs a fresh SF08 inspection, and a lift or inspection event without a time is refused. SF08 may be redone after a PASS: a certified stocker who finds a fault after the pass records FAIL, which tags the truck out by the same escalation and decision route. While a forklift refusal stands unreviewed no inspection is recorded, and a worker who refused never inspects.")
kl_add(SFS, "KL-SF-REFUSAL", "r2: while a refusal stands unreviewed nobody is directed to that class (SF28) and the truck is not inspected (SF08, forklift class); COMPLETED is refused while a refusal of any class stands unreviewed, while an emergency is active (no all-clear) or while a stop-work hazard is open (SF38); HELD and CANCELLED stay open so a job never waits on an absent supervisor.")
kl_add(SFS, "KL-SF-MEMORY", "r2: each requisition and each disposal recommendation is decided once (SF14 / SF15 only while REQUESTED, SF25 / SF26 only while RECOMMENDED) and each approved disposal is carried out once (SF27); any number may follow one another in a job. A job with a requisition awaiting the supervisor, or a disposal recommended or approved but not carried out, closes only as HELD (SF38).")
kl_add(SFS, "KL-SF-ORDERS", "r2: whether an order is restricted comes from the item master (item.restricted): SF01 refuses an order whose restricted flag differs from it, and SF18, SF19 and SF20 read the item master. A delivery found short, over or damaged against the invoice is reported to the supervisor (SF04, target STOCK) before the job closes COMPLETED; taking the difference up with the supplier is the supervisor's step, outside this record.")
kl_add(SFS, "KL-SF-EMERGENCY", "r2: an SF30 event that names no person (no event.by) is refused by the engine as ACTOR before the op's own rules are read (every human act names its person); KEY's call screen always carries the signed-in stocker.")

# ---- r3: AUDIT-A2-D116-r2 (53-7065.00) ----
RECOMX = lambda batch="b-78", reason="EXCESS", by="st2": E("SF24", {"batchId": batch, "reason": reason}, None, None, by)
# F4 a batch disposed of in this job is never put up again; one disposal at a time
fneg("N-R3-4-SF24-disposed-batch-recommended-again (A2-SF-AC04-01, A2-SF-AC04-02)", _R9, 9, {"params": {"batchId": "b-77"}}, "GUARD")
fneg("N-R3-4-SF24-new-recommendation-while-an-approved-disposal-is-not-carried-out", _R9, 8, {"event": RECOM("b-78")}, "GUARD")
# F5 a receiving job completes on put-away, or on the disposal of a damaged delivery as defective; never on an unrelated disposal
_f5 = timed([FOPEN(), RECV(), CMPv(), RECOMX(), DAPP("RECLAIM", "su1"), DISPOSE(), PRC(), LOC(), SHELF(), FCLOSE()])
_F5 = "R3-5-receiving-match-old-batch-disposed-then-priced-located-shelved-completed"
SFS["scenarios"].append((_F5, None, None, FI, _f5, [(5, {"disp.status": "DONE", "disp.doneBatches": ["b-78"]}), (8, {"stock.shelved": True})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, []))
fneg("N-R3-5-SF38-receiving-completed-on-unrelated-disposal (A2-SF-AC06-01)", _F5, 6, {"event": FCLOSE()}, "GUARD")
fneg("N-R3-5-SF38-damaged-delivery-completed-on-an-excess-stock-disposal", T_DMG, fk(T_DMG, "SF38"),
     {"before": {fk(T_DMG, "SF24"): {"params": {"batchId": "b-78", "reason": "EXCESS"}}}}, "GUARD")  # r4: b-78 (the delivery's own b-77 may not be put up as EXCESS)
# F6 on a DG-item job every direction is DG work for the refusal rule, whatever its task label
_f6a = timed([FOPEN(), RFDG("st2"), RFDGc("su1"), DIRECT("st4", "STOCKING"), FCLOSE("HELD")])
_F6A = "R3-6-DG-refusal-reviewed-colleague-directed-to-stocking"
SFS["scenarios"].append((_F6A, None, None, FI, _f6a, [(2, {"refusal.DG.standing": False}), (3, {"direction.to": "st4", "direction.task": "STOCKING"})],
                         {"case.status": "CLOSED", "case.outcome": "HELD", "direction.log": ["st4"]}, []))
fneg("N-R3-6-SF28-DG-refuser-directed-under-order-filling-label (A2-SF-AC07-01)", _F6A, 2, {"event": DIRECT("st2", "ORDER_FILLING")}, "GUARD")
fneg("N-R3-6-SF28-colleague-directed-to-stock-DG-while-refusal-stands (A2-SF-AC07-02)", _F6A, 2, {"event": DIRECT("st4", "STOCKING")}, "GUARD")
fneg("N-R3-6-SF28-DG-refuser-directed-to-stocking-after-review", _F6A, 3, {"params": {"to": "st2"}}, "GUARD")
_f6b = timed([FOPEN("FLOOR"), RFDG("st2"), DIRECT("st2", "STOCKING"), FCLOSE("HELD")])
SFS["scenarios"].append(("R3-6-general-item-job-direction-not-stopped-by-a-DG-refusal", None, None, FGEN, _f6b,
                         [(2, {"direction.log": ["st2"]})], {"case.status": "CLOSED", "case.outcome": "HELD"}, []))
# F7 the receiving examination needs DG training for DG, reads the DG refusal and stops with every other physical step in an emergency
_f7a = timed([FOPEN(), RECV(), FCALL("st4"), FCLR("su1"), CMPv(), PRC(), LOC(), SHELF(), FCLOSE()])
_F7A = "R3-7-emergency-during-receiving-all-clear-then-checked-priced-shelved-completed"
SFS["scenarios"].append((_F7A, None, None, FI, _f7a, [(2, {"emergency.active": True}), (3, {"emergency.active": False}), (4, {"recv.finding": "MATCH"})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [("emergency services", "forklift tip-over, operator trapped")]))
fneg("N-R3-7-SF03-receiving-check-during-active-emergency (A2-SF-AC11-03)", _F7A, 3, {"event": CMPv()}, "GUARD")
_f7b = timed([FOPEN(), RECV(), FCALL("st4"), FCLOSE("HELD")])
SFS["scenarios"].append(("R3-7-emergency-during-receiving-no-all-clear-closed-held", None, None, FI, _f7b, [(2, {"emergency.active": True})],
                         {"case.status": "CLOSED", "case.outcome": "HELD", "emergency.active": True},
                         [("emergency services", "forklift tip-over, operator trapped")]))
fneg("N-R3-7-SF03-receiving-check-while-hazard-open", T_RECV, kr_("SF03"), {"insert": FHAZ("st3")}, "GUARD")
fneg("N-R3-7-SF03-DG-delivery-examined-while-DG-refusal-stands (A2-SF-AC07-03)", T_RECV, kr_("SF03"), {"insert": RFDG("st4")}, "GUARD")
fneg("N-R3-7-SF03-untrained-stocker-examines-DG-delivery (A2-SF-AC08-01)", T_RECV, kr_("SF03"), {"by": "st3"}, "GUARD")
fneg("N-R3-7-SF05-price-marking-during-active-emergency (A2-SF-AC11-03)", T_RECV, kr_("SF05"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-R3-7-SF05-DG-price-marking-while-DG-refusal-stands", T_RECV, kr_("SF05"), {"insert": RFDG("st4")}, "GUARD")
fneg("N-R3-7-SF08-truck-inspection-during-active-emergency", T_RECV, kr_("SF08"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-R3-7-SF12-inventory-count-during-active-emergency", T_RECV, kr_("SF12"), {"insert": FCALL("st3")}, "GUARD")
fneg("N-R3-7-SF17-order-check-during-active-emergency", T_SALE, ks("SF17"), {"insert": FCALL("st3")}, "GUARD")
# M4 (A2-SF-AC06-02) a job in which stock was disposed of is never CANCELLED
fneg("N-R3-M4-SF38-cancelled-after-disposal-carried-out", T_DECL, kd_("SF38"), {"params": {"outcome": "CANCELLED"}}, "GUARD")
# M5 (A2-SF-AC11-02) the same worker may be directed again to another task
_m5 = timed([FOPEN(), DIRECT("st3", "STOCKING"), DIRECT("st3", "ORDER_FILLING"), DIRECT("st4", "ORDER_FILLING"), FCLOSE("HELD")])
_M5 = "R3-M5-same-worker-directed-to-stocking-then-to-order-filling"
SFS["scenarios"].append((_M5, None, None, FI, _m5, [(2, {"direction.to": "st3", "direction.task": "ORDER_FILLING"})],
                         {"case.status": "CLOSED", "direction.log": ["st3", "st3", "st4"]}, []))
fneg("N-R3-M5-SF28-same-worker-same-task-twice-running", _M5, 2, {"params": {"task": "STOCKING"}}, "GUARD")

kl_add(SFS, "KL-SF-EMERGENCY", "r3: the steps stopped by an active emergency or an open stop-work hazard are receiving and counting (SF02), the receiving examination (SF03), price marking (SF05), put-away (SF07), the truck inspection and lifts (SF08, SF09), the inventory count (SF12), picking (SF16), the order check (SF17), issue (SF19), displays and cleaning (SF22, SF23), disposal (SF27) and closing COMPLETED (SF38). The desk and counter steps are not stopped: reports and escalations (SF04, SF10), the location choice (SF06), requisitions and disposal recommendations and their decisions (SF13 to SF15, SF24 to SF26), the certification and collector check and payment at the counter (SF18, SF20), customer advice (SF21) and direction of workers (SF28).")
kl_add(SFS, "KL-SF-REFUSAL", "r3: the receiving examination and the price marking of dangerous goods (SF03, SF05) need DG training and read the DG refusal like every other DG step. On a job whose item is dangerous goods every direction of a worker (SF28) counts as DG work for the refusal rule, whatever task label the director gives it: nobody is directed while a DG refusal stands unreviewed and a DG refuser is never directed in that job; on a general-item job only the DG_HANDLING label is DG work. The task label is the director's own statement: DG training of the directed worker is required for the DG_HANDLING label only, and each DG step that worker then takes checks the training register itself. Forklift work is read from the FORKLIFT label only.")
kl_add(SFS, "KL-SF-MEMORY", "r3: a stock batch disposed of in this job (SF27, remembered in disp.doneBatches) is not put up for disposal again in this job, and no new recommendation is made while one is recommended or approved and not yet carried out (SF24). Batches disposed of in earlier jobs are not carried in: the batch list (stock.batches) is a set-up input. A job in which stock was disposed of is never closed CANCELLED (SF38).")
kl_add(SFS, "KL-SF-CORE", "r3: a receiving job closes COMPLETED when the delivery was put away (SF07), or, for a delivery found damaged, on its disposal; any other disposal in the job does not stand for the put-away. r4 (A3-SF-AC06-08, A3-SF-AC06-18; replaces the r3 'latest disposal' rule): the count (SF02) names the stock batch the delivery is received into (recv.batchId: a batch on file with no disposal in this job yet, none carried out, declined, recommended or approved); that batch is put up for disposal (SF24) only after the receiving check, and after a check that found damage only as DEFECTIVE; a damaged delivery closes COMPLETED only when that batch is in disp.doneBatches (written by SF27 of this job). A disposal of another batch, carried out before or after, and a declined recommendation of another batch neither make nor stop the COMPLETED close; a declined disposal of the delivery's own batch cannot be put up again, so the job closes HELD. That the named batch physically holds the delivered goods is the stocker's count sheet (signed); the model does not check it against a goods-receipt system. A counter order paid and not issued may close HELD (A3-SF-RG-A2-RG-SF-AC04-11, minor): the refund or return is outside this core version and the till receipt (sale.receiptNo) stays on the job record.")
kl_add(SFS, "KL-SF-STAFFING", "r3: the same worker may be directed more than once in a job (SF28), but not to the same task twice running; every direction is logged (direction.log may name a worker more than once).")


# ---- r4: AUDIT-A3-D116-r3 (53-7065.00) ----
# R4-2 a damaged delivery completes on the disposal of its own batch: SF02 names the batch the delivery is received into (on file, with no
# disposal in this job yet), SF24 puts that batch up only after its receiving check and, when the check found damage, only as DEFECTIVE,
# and SF38 reads disp.doneBatches (written by SF27) for that batch; declined or carried-out disposals of other batches change nothing.
_b08 = timed([FOPEN(), RECV(), CMPv("DAMAGED", dfx=True), DMG(), RECOM("b-77"), DAPP("RETURN_TO_VENDOR", "su1"), DISPOSE(), RECOMX("b-78", "EXCESS"),
              DDECL("su1"), FCLOSE()])
_B08 = "R4-2-damaged-delivery-batch-disposed-then-other-batch-declined-completed"
SFS["scenarios"].append((_B08, None, None, FGEN, _b08,
                         [(1, {"recv.batchId": "b-77"}), (6, {"disp.doneBatches": ["b-77"]}), (8, {"disp.status": "DECLINED"})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED", "disp.declinedBatches": ["b-78"]}, [(SSU, "damage reported")]))
_B08P = "A3-SF-AC06-08-defective-done-then-declined-recommendation-completes"
SFS["scenarios"].append((_B08P, None, None, FGEN, timed([FOPEN(), RECV(), CMPv("DAMAGED", dfx=True), DMG("STOCK", "r-1", "st1"), RECOM("b-77", "st1"),
                                                        DAPP("RETURN_TO_VENDOR", "su1"), DISPOSE(), RECOMX("b-78", "EXCESS", "st2"), DDECL("su1"), FCLOSE()]),
                         [(8, {"disp.status": "DECLINED"})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
_b08b = timed([FOPEN(), RECV(), CMPv("DAMAGED", dfx=True), DMG(), RECOM("b-77"), DAPP("RETURN_TO_VENDOR", "su1"), DISPOSE(), RECOMX("b-78", "EXCESS"),
               DAPP("DISPOSE", "su2"), DISPOSE(), FCLOSE()])
SFS["scenarios"].append(("R4-2-damaged-delivery-batch-disposed-then-other-batch-disposed-as-excess-completed", None, None, FGEN, _b08b,
                         [(9, {"disp.doneBatches": ["b-77", "b-78"]})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
_b18 = [FOPEN(), RECOMX("b-78", "DEFECTIVE"), DAPP("DISPOSE", "su1"), DISPOSE(), RECV(), CMPv("DAMAGED", dfx=True), DMG()]
_B18 = "R4-2-old-batch-disposed-before-the-count-damaged-delivery-closed-held"
SFS["scenarios"].append((_B18, None, None, FGEN, timed(_b18 + [FCLOSE("HELD")]), [(3, {"disp.doneBatches": ["b-78"]}), (5, {"recv.finding": "DAMAGED"})],
                         {"case.status": "CLOSED", "case.outcome": "HELD"}, [(SSU, "damage reported")]))
fneg("A3-SF-AC06-18-disposal-before-the-delivery-stands-for-damaged-delivery", _B18, 7, {"event": FCLOSE()}, "GUARD")
_B18P = "R4-2-old-batch-disposed-before-the-count-then-delivery-batch-disposed-completed"
SFS["scenarios"].append((_B18P, None, None, FGEN, timed(_b18 + [RECOM("b-77"), DAPP("RETURN_TO_VENDOR", "su1"), DISPOSE(), FCLOSE()]),
                         [(9, {"disp.doneBatches": ["b-78", "b-77"]})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("N-R4-2-SF02-delivery-received-into-a-batch-disposed-of-earlier-in-the-job", _B18, 4, {"params": {"batchId": "b-78"}}, "GUARD")
fneg("N-R4-2-SF02-delivery-received-into-a-batch-with-an-approved-disposal", _B18, 3, {"event": RECV(batch="b-78")}, "GUARD")
fneg("N-R4-2-SF02-delivery-received-into-a-batch-with-a-recommended-disposal", _B18, 2, {"event": RECV(batch="b-78")}, "GUARD")
fneg("N-R4-2-SF02-delivery-received-into-a-declined-batch", _B08, 1, {"init": {"disp.declinedBatches": ["b-77"]}}, "GUARD")
fneg("N-R4-2-SF02-delivery-batch-not-on-file", _B08, 1, {"params": {"batchId": "b-99"}}, "GUARD")
fneg("N-R4-2-SF02-delivery-batch-id-capitalised", _B08, 1, {"params": {"batchId": "B-77"}}, "PARAM")
fneg("N-R4-2-SF02-delivery-batch-id-padded", _B08, 1, {"params": {"batchId": "b-77 "}}, "PARAM")
fneg("N-R4-2-SF02-delivery-batch-missing", _B08, 1, {"event": E("SF02", {"count": 24}, ["count_sheet"], None, "st1")}, "PARAM")
fneg("N-R4-2-SF24-delivery-batch-put-up-before-its-check", _B08, 2, {"event": RECOM("b-77")}, "GUARD")
fneg("N-R4-2-SF24-damaged-delivery-batch-put-up-as-excess", _B08, 4, {"event": RECOMX("b-77", "EXCESS")}, "GUARD")
fneg("N-R4-2-SF24-damaged-delivery-batch-put-up-as-obsolete", _B08, 4, {"event": RECOMX("b-77", "OBSOLETE")}, "GUARD")
_b21 = timed([FOPEN(), RECV(), CMPv("DAMAGED", dfx=True), DMG(), RECOM("b-77"), DDECL("su1"), RECOMX("b-78", "DEFECTIVE"), DAPP("RETURN_TO_VENDOR", "su2"),
              DISPOSE(), FCLOSE("HELD")])
_B21 = "R4-2-delivery-batch-disposal-declined-other-batch-disposed-closed-held"
SFS["scenarios"].append((_B21, None, None, FGEN, _b21, [(5, {"disp.declinedBatches": ["b-77"]}), (8, {"disp.doneBatches": ["b-78"]})],
                         {"case.status": "CLOSED", "case.outcome": "HELD"}, [(SSU, "damage reported")]))
fneg("N-R4-2-SF38-declined-delivery-batch-laundered-through-a-defective-disposal-of-another-batch", _B21, 9, {"event": FCLOSE()}, "GUARD")
fneg("N-R4-2-SF24-declined-delivery-batch-put-up-again", _B21, 6, {"event": RECOM("b-77")}, "GUARD")
fneg("N-R4-2-SF38-damaged-delivery-completed-with-its-disposal-only-approved", _B08, 6, {"event": FCLOSE()}, "GUARD")
_b22 = timed([FOPEN(), RECV(), CMPv("MATCH"), RECOMX("b-77", "EXCESS"), DAPP("DISPOSE", "su1"), DISPOSE(), FCLOSE("HELD")])
SFS["scenarios"].append(("R4-2-matching-delivery-batch-disposed-as-excess-closed-held", None, None, FGEN, _b22, [(5, {"disp.doneBatches": ["b-77"]})],
                         {"case.status": "CLOSED", "case.outcome": "HELD"}, []))
fneg("N-R4-2-SF38-matching-delivery-completed-on-the-disposal-of-its-batch", "R4-2-matching-delivery-batch-disposed-as-excess-closed-held", 6,
     {"event": FCLOSE()}, "GUARD")
fneg("N-R4-2-SF01-setup-delivery-batch-carried-in", T_SALE, 0, {"init": {"recv.batchId": "b-77"}}, "GUARD")
fneg("N-R4-2-SF01-setup-disposed-batches-carried-in", T_SALE, 0, {"init": {"disp.doneBatches": ["b-77"]}}, "GUARD")
# R4 sweep: set-up flags are booleans (A3-SF-AC11-10); D15 typed ids
fneg("N-R4-SWEEP-SF01-setup-refusal-flag-as-text (A3-SF-AC11-10)", T_SALE, 0, {"init": {"refusal.DG.standing": "yes", "refusal.DG.no": 1, "refusal.DG.by": ["st2"]}}, "GUARD")
fneg("N-R4-SWEEP-SF01-setup-hazard-flag-as-text", T_SALE, 0, {"init": {"hazard.open": "yes", "hazard.no": 1}}, "GUARD")
SFS["scenarios"].append(("R4-SWEEP-emergency-call-on-a-text-flag-set-up-accepted-then-the-job-opens (A3-SF-AC01-11)", None, None,
                         init_of(FI, emergency__active="yes", emergency__calls=1), [FCALL("st3"), FOPEN(), FCLOSE("HELD")],
                         [(0, {"emergency.active": True, "emergency.calls": 2})], {"case.status": "CLOSED", "case.outcome": "HELD"},
                         [("emergency services", "forklift tip-over, operator trapped")]))
for nm, v in (("capitalised", "K1"), ("padded", "k1 "), ("zero-width", "k1\u200b")):
    fneg(f"N-R4-SWEEP-SF18-collector-id-{nm}", T_SALE, ks("SF18"), {"params": {"proxyId": v}}, "PARAM")
fneg("N-R4-SWEEP-SF18-buyer-id-capitalised", T_SALE, ks("SF18"), {"params": {"buyerId": "B1"}}, "PARAM")
fneg("N-R4-SWEEP-SF28-direct-a-capitalised-worker-id", T_RECV, kr_("SF28"), {"params": {"to": "ST3"}}, "PARAM")
fneg("N-R4-SWEEP-SF37-handover-to-a-padded-id", T_ABS, kfh, {"params": {"to": "st4 "}}, "PARAM")
fneg("N-R4-SWEEP-SF16-sku-capitalised", T_SALE, ks("SF16"), {"params": {"sku": "R410A-11"}}, "PARAM")
fneg("N-R4-SWEEP-SF08-truck-id-blank", T_FLFAIL, kf("SF08"), {"params": {"truck": " "}}, "PARAM")
fneg("N-R4-SWEEP-SF20-till-receipt-padded", T_SALE, ks("SF20"), {"params": {"receiptNo": "till-88 "}}, "PARAM")


SEEDED_R4 = ("r4 (engine kwm-engine-v2.16, D15; A3-{x}-AC11-{a}, -AC11-{b}; LC-D36 lesson of D114/D115: seeded flags, look-alike ids): the open "
             "({op}) refuses a set-up id, and the first entry of a roster or id list, that does not start as a canonical id (a lowercase "
             "ASCII letter or digit), so a blank, padded-left, capitalised or invisible-first id is refused; a carried-in emergency, hazard "
             "or refusal flag must be a boolean (text such as 'yes' is refused, and the emergency call is still accepted on such a set-up: "
             "the call writes a boolean, after which the case opens). Trusted-canonical (declared): the characters after the first, and "
             "entries of a roster or list after the first, are not checked; the engine matches them only by exact equality with typed "
             "actors and with params of type id, so a padded, capitalised or invisible entry is matched by nobody (a misspelt roster entry "
             "silently fails to include a person, a misspelt exclusion entry such as staff.all, staff.absent or training.lapsed silently "
             "fails to exclude one; the site must keep these lists canonical, and later non-text entries, A3-{x}-RG-A2-RG-{x}-AC11-{c}, stay "
             "matched by nobody). Every flag a close reads is written by an op of this case: the open refuses each of them carried in. "
             "Outside the model: a case whose initial state is already OPEN or CLOSED (no op produces either without the open's checks), "
             "where seeded workflow flags would not be checked.")
kl_add(SRS, "KL-SR-SEEDED-STATE", SEEDED_R4.format(x="SR", a="07", b="14", c="15", op="SR01"))
kl_add(SFS, "KL-SF-SEEDED-STATE", SEEDED_R4.format(x="SF", a="10", b="17", c="18", op="SF01"))
SRS["knownLimitations"].append(
 {"id": "KL-SR-TYPED-PARAMS", "severity": "minor", "description": "r4 (engine kwm-engine-v2.16, LC-D31a D15): every param that was a bare string is of type id, a canonical identifier (1 to 64 characters, a lowercase ASCII letter or digit first, then lowercase letters, digits, '.', '_' or '-'): the UN number and hazard class (SR02, SR11, SR12; 'un3163', '2.2', 'none' on a general shipment), the vendor reference (SR04), department and location (SR05), the supply item (SR06), the carrier (SR09), the document reference (SR11), the pickup reference and driver (SR13, SR14), the lapsed person (SR28) and the hand-over target (SR37). A blank, padded, capitalised or invisible-character value is refused before any guard (PARAM), so it can never stand in for, or dodge, a rostered person or a listed carrier, store or item. No param is free text in this record. Not checked: whether two different canonical ids name the same thing (a carrier entered as 'island-freight' and 'islandfreight' are two carriers); the set-up lists are the reference (KL-SR-SEEDED-STATE). Scenario set-up ids are canonical (sh-2001, shp-77, vendor-a, un3163, island-freight, dg-cage-1 ...); earlier controls that carry the capitalised ids (SH-2001, Vendor-A, UN3163 ...) are refused at their first typed param or at the open, by design."})
SFS["knownLimitations"].append(
 {"id": "KL-SF-TYPED-PARAMS", "severity": "minor", "description": "r4 (engine kwm-engine-v2.16, LC-D31a D15): every param that was a bare string is of type id (canonical identifier, lowercase ASCII letter or digit first): the delivery batch (SF02, new in r4), the damage report reference (SF04), price tag (SF05), location (SF06), truck (SF08), catalogue item (SF13), sku (SF16, SF17), order receipt (SF17), buyer and collector (SF18), till receipt (SF20), stock batch (SF24), the directed worker (SF28) and the hand-over target (SF37). A blank, padded, capitalised or invisible-character value is refused before any guard (PARAM), so a look-alike of a collector, buyer, worker or batch can neither pass nor dodge a check. No param is free text in this record. Not checked: whether two different canonical ids name the same thing; the set-up lists are the reference (KL-SF-SEEDED-STATE). Scenario set-up ids are canonical (job-3001, ord-501, r410a-11, b-77, fl-2, dg-cage-1 ...); earlier controls that carry the capitalised ids are refused at their first typed param or at the open, by design; a receiving control written before r4 has no batch for SF02 and is refused PARAM there."})
RULES_R4 = {
 "r4 bindings": "SR15 records dispatch.packNo; SR30 COMPLETED needs the latest inspection not a DG mismatch and, outbound, a MATCH of the dispatched pack; SF02 records recv.batchId (on file, no disposal yet); SF24 takes the delivery batch only after its check (DEFECTIVE after damage); SF38 COMPLETED on damage needs recv.batchId in disp.doneBatches",
 "r4 typed params (D15)": "every former bare string param is type id; set-up ids and first list entries start as canonical ids; carried-in emergency, hazard and refusal flags are booleans",
}


OMIT = "__omit__"  # r5: marks an SF03 count left out on purpose (fill_sf03 drops it)

# ===================================================================== r5: LC-D36 round 1 (REVIEW-D116-r4-reviewer-opus, HOLD)
# ---- r5: LC-D36 round 1 (43-5071.00) ----
# OPUS-SR-DG-01 (minor): a GENERAL shipment's item has hazard class none (SR01), so a class-3 item never opens as general cargo
sneg("OPUS-SR-DG-01-general-shipment-of-a-class-3-item-dispatched-by-untrained-clerk-via-non-dg-carrier", S_OUT_GEN, 0,
     {"init": {"item.hazClass": "3"}}, "GUARD")
sneg("N-R5-SR01-general-shipment-of-a-class-2.2-item", S_IN_GEN, 0, {"init": {"item.hazClass": "2.2"}}, "GUARD")
sneg("N-R5-SR01-dg-shipment-with-un-number-none", S_IN_DG, 0, {"init": {"item.unNumber": "none"}}, "GUARD")
# OPUS-SR-LIVE-06 (minor, liveness): the booked carrier fails to collect; the clerk re-plans with another approved carrier (SR09, once per
# carrier, before dispatch), books it (SR13, once per planned carrier, new pickup reference), checks its driver and dispatches (SR15 needs
# the booking of the currently planned carrier)
SI2 = init_of(SI, carriers__dgApproved=["island-freight", "caribe-haulage"])
_l06 = [OPEN_("OUTBOUND"), PLAN(), PRICE(), DOCS(), PACK(), INSP(by="c2"), REC(), BOOK(), PLAN(carrier="caribe-haulage", env="OTHER_REQUIRED"),
        DOCS(ref="bol-10"), BOOK(to="caribe-haulage", ref="pu-56")]  # r6: documents redone for the new plan
_L06 = "OPUS-SR-LIVE-06-booked-dg-carrier-fails-to-collect-rebooked-with-another-dg-carrier"
SRS["scenarios"].append((_L06, None, None, SI2, timed(_l06 + [DRIVER("c2", "d2", "pu-56"), DISP(), CLOSE()]),
                         [(8, {"route.carrier": "caribe-haulage", "route.carriers": ["island-freight", "caribe-haulage"], "route.planNo": 2}),
                          (9, {"docs.planNo": 2, "docs.log": ["bol-9", "bol-10"]}),
                          (10, {"booking.carrier": "caribe-haulage", "booking.refs": ["pu-55", "pu-56"], "booking.carriers": ["island-freight", "caribe-haulage"]}),
                          (11, {"pickup.ref": "pu-56", "pickup.proxyId": "d2"})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "dispatch.driver": "d2"}),
                         [("island-freight", "collection booking and DG instructions"), ("caribe-haulage", "collection booking and DG instructions")]))
_L06D = "R5-SR-driver-checked-for-the-first-booking-checked-again-for-the-new-booking-dispatched"
SRS["scenarios"].append((_L06D, None, None, SI2, timed(_l06[:8] + [DRIVER("c2", "d1", "pu-55")] + _l06[8:] + [DRIVER("c2", "d1", "pu-56"), DISP(), CLOSE()]),
                         [(8, {"pickup.ref": "pu-55"}), (12, {"pickup.ref": "pu-56", "pickup.checkedIds": ["d1", "d1"]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED"}),
                         [("island-freight", "collection booking and DG instructions"), ("caribe-haulage", "collection booking and DG instructions")]))
sneg("N-R5-SR15-dispatch-on-the-first-booking-after-a-re-plan", _L06D, 11, {"event": DISP()}, "GUARD")
sneg("N-R5-SR15-dispatch-on-the-old-driver-check-after-re-booking", _L06D, 12, {"event": DISP()}, "GUARD")
sneg("N-R5-SR14-same-driver-same-pickup-checked-twice-running", _L06D, 9, {"event": DRIVER("c2", "d1", "pu-55")}, "GUARD")
sneg("N-R5-SR09-re-plan-with-a-carrier-already-planned", _L06, 8, {"params": {"carrier": "island-freight"}}, "GUARD")
sneg("N-R5-SR09-dg-re-plan-with-a-carrier-not-dg-approved", _L06, 8, {"init": {"carriers.dgApproved": ["island-freight"]}}, "GUARD")
sneg("N-R5-SR09-re-plan-after-dispatch", S_OUT_DG, k3("SR15") + 1, {"event": PLAN(carrier="caribe-haulage"),
     "init": {"carriers.dgApproved": ["island-freight", "caribe-haulage"]}}, "GUARD")
sneg("N-R5-SR13-second-booking-without-a-re-plan", S_OUT_DG, k3("SR13") + 1, {"event": BOOK(ref="pu-56")}, "GUARD")
sneg("N-R5-SR13-re-booking-reuses-the-first-pickup-reference", _L06, 10, {"params": {"pickupRef": "pu-55"}}, "GUARD")
sneg("N-R5-SR13-re-booking-message-to-the-carrier-that-failed", _L06, 10, {"event": BOOK(to="island-freight", ref="pu-56")}, "COMM")
sneg("N-R5-SR13-re-booking-after-dispatch", S_OUT_DG, k3("SR15") + 1, {"event": BOOK(ref="pu-56")}, "GUARD")
sneg("N-R5-SR01-setup-planned-carriers-carried-in", S_OUT_DG, 0, {"init": {"route.carriers": ["island-freight"]}}, "GUARD")
sneg("N-R5-SR01-setup-booking-refs-carried-in", S_OUT_DG, 0, {"init": {"booking.refs": ["pu-55"]}}, "GUARD")
kl_add(SRS, "KL-SR-DRIVER", "r5 (OPUS-SR-LIVE-06): a carrier that fails to collect is replaced: SR09 re-plans before dispatch with a carrier not planned before in this case (every planned carrier logged in route.carriers; a carrier once replaced is not planned again in the same case, a new case is opened for that), SR13 books the newly planned carrier once with a new pickup reference (booking.refs, booking.carriers), SR14 checks the driver again for the new pickup reference (also the same driver), and SR15 dispatches only on the booking of the currently planned carrier and that booking's driver check. The charge (SR10) is computed once for the first route; a different rate after a re-plan is settled outside this record.")
kl_add(SRS, "KL-SR-CORE", "r5 (OPUS-SR-DG-01): the open (SR01) ties the shipment type to the item's safety data both ways: GENERAL needs UN number none and hazard class none, DG needs a UN number and a hazard class; contradictory master data is refused at the open.")

# ---- r5: LC-D36 round 1 (53-7065.00) ----
# OPUS-SF-CNT-01/-02 (moderate, task 23881): the receiving checker counts the items herself (SF03 qty); her finding follows her count against
# the invoice; a count that differs from the count sheet is reconciled (a recount by a further stocker, or a stock report to the supervisor
# via SF04) before pricing, location, disposal of the delivery batch or COMPLETED
_c01 = [FOPEN(), RECV(), CMPv("SHORT", "st2", qty=20)]
_C01 = "OPUS-SF-CNT-01-receiving-checker-records-the-shortage-she-counts"
SFS["scenarios"].append((_C01, None, None, FGEN, timed(_c01 + [FCLOSE("HELD")]),
                         [(2, {"recv.finding": "SHORT", "recv.checkQty": 20, "recv.count": 24, "recv.checkLog": [20]})],
                         {"case.status": "CLOSED", "case.outcome": "HELD"}, []))
fneg("OPUS-SF-CNT-01-receiving-checker-cannot-record-the-shortage-she-counts", _C01, 2, {"params": {"finding": "MATCH"}}, "GUARD")
_C02 = "OPUS-SF-CNT-02-shortage-found-at-the-check-reported-to-the-supervisor-priced-shelved-completed"
SFS["scenarios"].append((_C02, None, None, FGEN, timed(_c01 + [DMG("STOCK", "dr-4", "st2"), PRC(), LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(3, {"damage.targets": ["STOCK"]}), (6, {"stock.shelved": True})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED", "recv.checkQty": 20}, [(SSU, "damage reported")]))
fneg("OPUS-SF-CNT-02-shortage-found-at-the-check-cannot-be-reported-to-the-supervisor", _C02, 3, {"event": PRC()}, "GUARD")
fneg("N-R5-SF06-located-on-an-unreconciled-count", _C02, 3, {"event": LOC(loc="a-01")}, "GUARD")
fneg("N-R5-SF24-delivery-batch-put-up-on-an-unreconciled-count", _C02, 3, {"event": RECOMX("b-77", "EXCESS")}, "GUARD")
fneg("N-R5-SF38-completed-on-an-unreconciled-count", _C02, 3, {"event": FCLOSE()}, "GUARD")
fneg("N-R5-SF03-checker-count-missing", _C01, 2, {"event": E("SF03", {"finding": "SHORT", "defects": False, "damagedQty": 0, "qty": OMIT}, None, None, "st2")}, "PARAM")
fneg("N-R5-SF03-checker-records-over-on-a-short-count", _C01, 2, {"params": {"finding": "OVER"}}, "GUARD")
# recount by a further stocker that agrees with the count sheet; r6 (LC-D46): the checker and the recounter disagree, so the recount
# does not reconcile alone; the dissenting checker reports the difference (SF04) and the job completes (both counts stay logged)
_R5R = "R6-SF-recount-by-a-third-stocker-agrees-with-the-count-sheet-dissenting-checker-reports-priced-shelved-completed"
SFS["scenarios"].append((_R5R, None, None, FGEN, timed(_c01 + [CMPv("MATCH", "st3", qty=24), DMG("STOCK", "dr-9", "st2"), PRC(), LOC(loc="a-01"),
                                                                SHELF(), FCLOSE()]),
                         [(3, {"recv.finding": "MATCH", "recv.checkQty": 24, "recv.checkNo": 2, "recv.checkers": ["st2", "st3"], "recv.checkLog": [20, 24],
                               "recv.findingLog": ["SHORT", "MATCH"]}), (4, {"damage.targets": ["STOCK"]})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("N-R5-SF03-recount-by-the-first-checker", _R5R, 3, {"by": "st2"}, "GUARD")
fneg("N-R5-SF03-recount-by-the-counter", _R5R, 3, {"by": "st1"}, "GUARD")
fneg("N-R5-SF03-recount-after-the-stock-report", _C02, 4, {"event": CMPv("MATCH", "st3", qty=24)}, "GUARD")
fneg("N-R5-SF03-recount-after-a-check-that-agreed-with-the-count-sheet", T_ABS, 4, {"event": CMPv("MATCH", "st4", qty=24)}, "GUARD")
_R5S = "R5-SF-count-sheet-short-checker-finds-the-invoice-quantity-difference-reported-completed"
SFS["scenarios"].append((_R5S, None, None, FGEN, timed([FOPEN(), RECV(n=20), CMPv("MATCH", "st2", qty=24), DMG("STOCK", "dr-6", "st2"), PRC(),
                                                       LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(2, {"recv.finding": "MATCH", "recv.count": 20, "recv.checkQty": 24}), (3, {"damage.targets": ["STOCK"]})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("N-R5-SF05-priced-when-the-check-differs-from-the-count-sheet-unreported", _R5S, 3, {"event": PRC()}, "GUARD")
fneg("N-R5-SF38-completed-when-the-check-differs-from-the-count-sheet", _R5S, 3, {"event": FCLOSE()}, "GUARD")
fneg("N-R5-SF04-stock-report-on-a-check-that-agrees-and-matches", T_RECV, kr_("SF05"), {"event": DMG("STOCK", "dr-7", "st2")}, "GUARD")
# OPUS-SF-LIVE-14 (minor, liveness): damaged units are counted (SF03 damagedQty); the sound units of a partly damaged delivery are priced,
# located and shelved once the damage is reported; a wholly damaged delivery keeps the r4 disposal route
_L14 = "OPUS-SF-LIVE-14-one-crushed-carton-reported-the-23-sound-ones-priced-shelved-completed"
_l14 = [FOPEN(), RECV(), CMPv("DAMAGED", "st2", True, qty=24, dq=1)]
SFS["scenarios"].append((_L14, None, None, FGEN, timed(_l14 + [DMG("STOCK", "dr-5", "st2"), PRC(), LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(2, {"recv.finding": "DAMAGED", "recv.damagedQty": 1}), (6, {"stock.shelved": True})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
_L14N = "R5-SF-partly-damaged-delivery-sound-units-shelved-damage-unreported-closed-held"
SFS["scenarios"].append((_L14N, None, None, FGEN, timed(_l14 + [PRC(), LOC(loc="a-01"), SHELF(), FCLOSE("HELD")]),
                         [(5, {"stock.shelved": True})], {"case.status": "CLOSED", "case.outcome": "HELD"}, []))
fneg("N-R5-SF38-partly-damaged-delivery-completed-without-the-damage-report", _L14N, 6, {"event": FCLOSE()}, "GUARD")
fneg("N-R5-SF05-wholly-damaged-delivery-priced", T_DMG, fk(T_DMG, "SF04") + 1, {"event": PRC()}, "GUARD")
fneg("N-R5-SF03-damaged-number-above-the-checker-count", _L14N, 2, {"params": {"damagedQty": 25}}, "GUARD")
fneg("N-R5-SF03-damaged-finding-with-no-damaged-unit", _L14N, 2, {"params": {"damagedQty": 0}}, "GUARD")
fneg("N-R5-SF03-match-with-a-damaged-unit", T_RECV, kr_("SF03"), {"params": {"damagedQty": 1}}, "GUARD")
_l14r = [FOPEN(), RECV(), CMPv("DAMAGED", "st2", True, qty=22, dq=2)]
_L14R = "R5-SF-damaged-and-short-recounted-damage-kept-reported-sound-units-shelved-completed"
SFS["scenarios"].append((_L14R, None, None, FGEN, timed(_l14r + [CMPv("DAMAGED", "st3", True, qty=24, dq=2), DMG("STOCK", "dr-8", "st3"), PRC(),
                                                                LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(3, {"recv.checkQty": 24, "recv.damagedQty": 2})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("N-R5-SF03-recount-clears-the-damage-seen", _L14R, 3, {"event": CMPv("MATCH", "st3", qty=24)}, "GUARD")
fneg("N-R5-SF03-recount-lowers-the-damaged-number", _L14R, 3, {"params": {"damagedQty": 1}}, "GUARD")
# OPUS-SF-LIVE-13 (minor, liveness): SF22 once per area
_L13 = "OPUS-SF-LIVE-13-floor-job-sets-up-displays-and-then-clears-the-aisles"
SFS["scenarios"].append((_L13, None, None, FGEN, timed([FOPEN("FLOOR"), DISPLAY(), DISPLAY(area="AISLES"), FCLOSE()]),
                         [(2, {"floor.areas": ["DISPLAY", "AISLES"], "floor.area": "AISLES"})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, []))
fneg("N-R5-SF22-same-area-recorded-twice", _L13, 2, {"params": {"area": "DISPLAY"}}, "GUARD")
fneg("N-R5-SF22-area-during-an-active-emergency", _L13, 2, {"insert": FCALL("st2")}, "GUARD")
fneg("N-R5-SF01-setup-floor-areas-carried-in", T_FLOOR, 0, {"init": {"floor.areas": ["DISPLAY"]}}, "GUARD")
# R5 sweep (second-person checks that could not disagree with the first person): SF17, the order check, required the checker's sku and
# quantity to equal the pick, so a mispick found at the check could not be recorded; the checker now records MATCH or DIFFERENT, a
# DIFFERENT pick is not certified, paid or issued, and the order is picked again and checked again
_SW = "R5-SWEEP-order-check-finds-a-mispick-re-picked-rechecked-certified-paid-issued"
_sw = [FOPEN("ORDER"), PICK(), CHK(qty=1, finding="DIFFERENT")]
SFS["scenarios"].append((_SW, None, None, FI, timed(_sw + [PICK(), CHK(), CERT(), PAY(), ISSUE(), FCLOSE()]),
                         [(2, {"check.finding": "DIFFERENT", "check.pickNo": 1}), (3, {"pick.no": 2}), (4, {"check.finding": "MATCH", "check.pickNo": 2})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED", "issue.done": True, "check.log": ["st2", "st2"]}, []))
fneg("N-R5-SWEEP-SF17-match-recorded-on-a-short-pick", _SW, 2, {"params": {"finding": "MATCH"}}, "GUARD")
fneg("N-R5-SWEEP-SF17-different-recorded-on-a-correct-pick", T_SALE, ks("SF17"), {"params": {"finding": "DIFFERENT"}}, "GUARD")
fneg("N-R5-SWEEP-SF17-second-check-of-the-same-pick", _SW, 3, {"event": CHK()}, "GUARD")
fneg("N-R5-SWEEP-SF18-certification-check-after-a-different-finding", _SW, 3, {"event": CERT()}, "GUARD")
fneg("N-R5-SWEEP-SF20-payment-after-a-different-finding", _SW, 3, {"event": PAY()}, "GUARD")
fneg("N-R5-SWEEP-SF19-issue-after-a-different-finding", _SW, 3, {"event": ISSUE()}, "GUARD")
fneg("N-R5-SWEEP-SF16-re-pick-after-a-matching-check", T_SALE, ks("SF18"), {"event": PICK()}, "GUARD")
fneg("N-R5-SWEEP-SF16-second-pick-before-any-check", T_SALE, ks("SF17"), {"event": PICK()}, "GUARD")
fneg("N-R5-SWEEP-SF17-re-check-by-the-re-picker", _SW, 4, {"by": "st1"}, "GUARD")
fneg("N-R5-SWEEP-SF01-setup-check-finding-carried-in", T_SALE, 0, {"init": {"check.finding": "MATCH"}}, "GUARD")
fneg("N-R5-SF01-setup-checker-count-carried-in", T_RECV, 0, {"init": {"recv.checkQty": 24}}, "GUARD")
kl_add(SFS, "KL-SF-STAFFING", "r5 (OPUS-SF-CNT-01/-02): the receiving check is an independent count: the checker (never the counter) records her own count of the items received and the number damaged (SF03 qty, damagedQty), and her finding follows her count against the invoice; a count that differs from the count sheet stands recorded against it (recv.checkQty against recv.count, every check's count in recv.checkLog) and is reconciled before the stock is priced or located, the delivery batch is put up for disposal, or the job closes COMPLETED (r5 allowed a recount to reconcile; r6 replaces that: a recount by a further stocker who has neither counted nor checked this delivery may be made, damage once seen is never cleared and its number never lowered, but only a stock report to the supervisor (SF04), who then holds every number, reconciles a difference). r6 (LC-D46, OPUS2-SF-RC-01/-02/-03): there is at most one recount (two checks in all: SF03 refuses a third), made only after a first check that differed from the count sheet and before any stock report; a recount never reconciles by itself, since after it either two checks differ from the count sheet or the checker and the recounter disagree, so only the stock report to the supervisor (SF04) reconciles; the one case reconciled without a report is a single check that agrees with the count sheet. SF04 accepts a stock report on any logged check that differed from the count sheet, also from the checker who found it after a recount agreed with the sheet. Every check stays in the history (recv.checkers, recv.checkLog, recv.findingLog, recv.damagedLog); the latest check never replaces an earlier one for reconciliation. The order check (SF17) is likewise the checker's own finding: MATCH or DIFFERENT (r5 sweep).")
kl_add(SFS, "KL-SF-CORE", "r5 (OPUS-SF-LIVE-14): the checker records how many units are damaged (SF03 damagedQty). When only part of the delivery is damaged, the sound units are priced, located and shelved and the job closes COMPLETED once the damage was reported to the supervisor (SF04); the damaged units are set aside for the supervisor's claim with the supplier, which, with their return or write-off, is outside this record (the delivery batch, recv.batchId, is the batch of the sound units). A wholly damaged delivery (damagedQty equal to the checker's count) keeps the r4 route: its own batch disposed of as DEFECTIVE. Stock quantities on the shelf are not modelled. r5 (OPUS-SF-LIVE-13): displays, shelves and aisles (SF22) are each recorded once per job.")
kl_add(SFS, "KL-SF-ORDERS", "r5 sweep: the order checker (SF17) records the sku and quantity she finds and her finding (MATCH only when they equal the order and the pick, DIFFERENT otherwise); a DIFFERENT pick is never certified (SF18), paid (SF20) or issued (SF19); it is picked again (SF16, only after a DIFFERENT check of the current pick, every picker logged) and checked again by someone other than the new picker, once per pick. Returning mispicked goods to their bin is outside this record.")
RULES_R5 = {
 "r5 independent second-person checks": "SF03 takes the checker's own count (qty) and damaged number (damagedQty); RECON (latest check agrees with the count sheet, or a stock report after it) gates SF05, SF06, SF24 on the delivery batch and SF38 COMPLETED; SF03 recount only while unreconciled, by a new stocker, damage sticky; SF17 finding MATCH|DIFFERENT, SF16 re-pick after DIFFERENT, SF18/SF19/SF20 need check.finding=MATCH",
 "r5 repeats keyed and logged": "SR09 per carrier (route.carriers, before dispatch), SR13 per planned carrier (booking.refs, booking.carriers), SR14 per (driver, pickup ref), SR15 needs booking.carrier=@route.carrier; SF22 per area (floor.areas); SF03 per new checker (recv.checkers, recv.checkLog); SF16 per DIFFERENT check; SF17 per pick (check.log)",
 "r5 set-up": "SR01: GENERAL needs item.hazClass none (OPUS-SR-DG-01)",
}


# ===================================================================== r6: LC-D36 round 2 (REVIEW-D116-r5-reviewer-opus, HOLD; LC-D46)
# ---- r6: LC-D36 round 2 (43-5071.00) ----
# OPUS2-SR-DOC-01 (minor): after a re-plan (another carrier, here also another mode) the documents made for the first plan were
# dispatched; SR11 is now redone for the plan in force (docs.planNo = route.planNo) and SR15 dispatches only on those documents
_D1 = "R6-SR-re-planned-from-road-to-air-documents-redone-booked-driver-checked-dispatched"
_d1 = [OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), BOOK(), PLAN(carrier="caribe-haulage", env="OTHER_REQUIRED", m="AIR")]
SRS["scenarios"].append((_D1, None, None, SI2, timed(_d1 + [DOCS(ref="bol-10"), BOOK(to="caribe-haulage", ref="pu-56"), DRIVER("c2", "d2", "pu-56"),
                                                         DISP(), CLOSE()]),
                         [(6, {"route.planNo": 2, "route.method": "AIR", "route.methods": ["ROAD", "AIR"], "docs.planNo": 1}),
                          (7, {"docs.planNo": 2, "docs.ref": "bol-10", "docs.log": ["bol-9", "bol-10"]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "dispatch.driver": "d2"}),
                         [("island-freight", "collection booking and DG instructions"), ("caribe-haulage", "collection booking and DG instructions")]))
_D1H = "R6-SR-re-planned-documents-not-redone-booked-driver-checked-closed-held"
SRS["scenarios"].append((_D1H, None, None, SI2, timed(_d1 + [BOOK(to="caribe-haulage", ref="pu-56"), DRIVER("c2", "d2", "pu-56"), CLOSE("HELD")]),
                         [(8, {"pickup.ref": "pu-56", "docs.planNo": 1, "route.planNo": 2})], dict(CLOSED, **{"case.outcome": "HELD"}),
                         [("island-freight", "collection booking and DG instructions"), ("caribe-haulage", "collection booking and DG instructions")]))
sneg("OPUS2-SR-DOC-01-re-planned-from-road-to-air-with-another-carrier-dispatched-on-the-first-bill-of-lading", _D1H, 9, {"event": DISP()}, "GUARD")
sneg("N-R6-SR15-dispatch-after-a-re-plan-before-anything-is-redone", _D1, 7, {"event": DISP()}, "GUARD")
sneg("N-R6-SR11-documents-redone-twice-for-the-same-plan", _D1, 8, {"event": DOCS(ref="bol-11")}, "GUARD")
sneg("N-R6-SR11-redone-documents-with-another-un-number", _D1, 7, {"params": {"un": "un1978"}}, "GUARD")
sneg("N-R6-SR11-redone-documents-by-an-untrained-cover", _D1, 7, {"insert": ABS("c2"), "by": "c3"}, "GUARD")
sneg("N-R6-SR11-redone-documents-unsigned", _D1, 7, {"att": {"shipper_declaration": None}}, "ATTEST")
_D2H = "R6-SR-same-mode-re-plan-documents-not-redone-closed-held"
SRS["scenarios"].append((_D2H, None, None, SI2, timed(_l06[:9] + [BOOK(to="caribe-haulage", ref="pu-56"), DRIVER("c2", "d2", "pu-56"), CLOSE("HELD")]),
                         [(10, {"pickup.ref": "pu-56", "docs.planNo": 1, "route.planNo": 2})], dict(CLOSED, **{"case.outcome": "HELD"}),
                         [("island-freight", "collection booking and DG instructions"), ("caribe-haulage", "collection booking and DG instructions")]))
sneg("N-R6-SR15-road-re-plan-to-another-carrier-dispatched-on-the-first-carriers-documents", _D2H, 11, {"event": DISP()}, "GUARD")
_D3 = "R6-SR-re-planned-before-any-document-documents-made-once-dispatched"
SRS["scenarios"].append((_D3, None, None, SI2, timed([OPEN_("OUTBOUND"), PLAN(), PLAN(carrier="caribe-haulage", env="OTHER_REQUIRED"), DOCS(), PACK(),
                                                      INSP(by="c2"), BOOK(to="caribe-haulage", ref="pu-56"), DRIVER("c2", "d2", "pu-56"), DISP(), CLOSE()]),
                         [(3, {"docs.planNo": 2, "docs.log": ["bol-9"]})], dict(CLOSED, **{"case.outcome": "COMPLETED"}),
                         [("caribe-haulage", "collection booking and DG instructions")]))
sneg("N-R6-SR11-second-documents-after-a-re-plan-made-before-the-documents", _D3, 4, {"event": DOCS(ref="bol-10")}, "GUARD")
sneg("N-R6-SR01-setup-plan-number-carried-in", S_OUT_DG, 0, {"init": {"route.planNo": 1}}, "GUARD")
sneg("N-R6-SR01-setup-documents-plan-number-carried-in", S_OUT_DG, 0, {"init": {"docs.planNo": 1}}, "GUARD")
sneg("N-R6-SR01-setup-documents-log-carried-in", S_OUT_DG, 0, {"init": {"docs.log": ["bol-9"]}}, "GUARD")
sneg("N-R6-SR01-setup-planned-methods-carried-in", S_OUT_DG, 0, {"init": {"route.methods": ["ROAD"]}}, "GUARD")
kl_add(SRS, "KL-SR-DRIVER", "r6 (OPUS2-SR-DOC-01): every plan is numbered (SR09 route.planNo, every planned carrier and method logged) and the shipping documents with the DG declaration (SR11) are made for the plan in force (docs.planNo; every set of documents logged in docs.log): after a re-plan (a re-plan always names a carrier not planned before in this case, r5, so the carrier changes and the mode may change with it; a mode change with the same carrier is refused and needs a new case, OPUS3-SR-DOC-02), SR11 is redone once for the new plan, and SR15 dispatches only on documents made for the plan in force (r7 correction, OPUS3-SR-DOC-01: in r6 the redo could be the first plan's documents presented again, same reference and the same signature bound only to the case and shipment; see the r7 sentence below). The pack is not redone on a re-plan: whether its packaging and marks suit the new mode (for example air rules after road) is the clerk's judgement under the rules named in KL-SR-LAW-1, which KEY does not check; a re-plan made before any document needs no redo.")
kl_add(SRS, "KL-SR-DRIVER", "r7 (OPUS3-SR-DOC-01): every set of shipping documents has its own reference, never one used before in this case (SR11 docRef not in docs.log), and the signed shipper's declaration is bound to the plan number (route.planNo) as well as the case and shipment, so after a re-plan (or a lapse redo) the earlier documents cannot be presented again as the redo: a repeated reference is refused and a declaration signed for an earlier plan does not bind. SR15 dispatches only on documents made for the plan in force (docs.planNo). Whether a new reference names really new paper is the clerk's act; the model sees the reference and the signature.")
kl_add(SRS, "KL-SR-LAPSE", "r7 (OPUS3-SR-RL3-08, LC-D49): what a lapse report may change is exactly this. Every inspection stays logged (inspect.log, inspect.qtyLog, inspect.damagedLog, inspect.byLog); the latest inspection is the one dispatch, delivery and closing read, but it never erases an earlier one. On an inbound shipment a lapsed inspector's DISCREPANCY (and any inbound discrepancy or DG mismatch) is never superseded without a vendor contact: SR02 refuses a new inspection until the vendor was contacted about the latest one (SR04, keyed to its inspection number, with its own reference), so every inbound inspection that found a difference is taken up with the vendor, and no later inspection, by a trained and non-lapsed inspector or anyone else, can make an earlier shortage vanish. The re-inspection after a REASSIGNED decision is then the trained inspector's own finding and is what delivery and closing read; if it matches, the vendor already holds the earlier report, and telling the vendor that a trained count found the full quantity is outside this record. A lapse report names a person on the DG training register (staff.dgTrained; SR28); the renewal date it rests on is on that register, outside this record (externalAuthorities training.lapsed), so a clerk could report a colleague whose training has not lapsed: that only takes the colleague off DG work and makes DG work be redone (the safe direction), and can no longer discard a finding. DG duties are reassigned at most twice in a case (SR29 lapse.decisions; the third decision can only be HOLD, after which the case never completes).")
kl_add(SRS, "KL-SR-MEMORY", "r7: the r3 sentence 'when the latest inspection is a match no further contact is required' holds only because, from r7, an inbound inspection that found a discrepancy or DG mismatch cannot be followed by a new inspection before its own vendor contact (SR02 VENDOR_FIRST): every contact is logged with the inspection number it answers (discrepancy.log) and each has a reference never used before in the case (discrepancy.refs).")
kl_add(SRS, "KL-SR-CRITICAL", "r7: on an inbound shipment the re-inspection after a REWORK decision follows the vendor contact about the mismatch (SR04, POST_CLOSE's DG nonconformance taken up with the vendor); every DG decision stays logged (critical.decisionLog).")
kl_add(SRS, "KL-SR-RECORD", "r7: the record of every inspection number taken stays logged (record.log), and every inspection's finding, quantity, damage and inspector stays in the inspection log (inspect.log and its companions), so a later record replaces an earlier one only as the current record.")
SRS["reviewLintAccepted"] = {
 "RL3_LAST_WINS:inspect.finding": "r7 (OPUS3-SR-RL3-08): no longer flagged, kept as the statement of the rule: the latest inspection is the current one, but SR02 logs every finding, quantity, damage and inspector (inspect.log, qtyLog, damagedLog, byLog), and on an inbound shipment an inspection that found a discrepancy or DG mismatch is never followed by a new one before its vendor contact (VENDOR_FIRST, discrepancy.log), so no earlier difference vanishes (KL-SR-LAPSE r7, KL-SR-MEMORY r7, KL-SR-CRITICAL r4/r7). The r6 text claimed this for the latest inspection only; that was wrong (OPUS3-SR-RL3-08).",
 "RL3_LAST_WINS:req.status": "a new requisition is made only when none is REQUESTED; each is decided once, a declined item is kept in req.declinedItems and approved spend in budget.spent, so the next requisition legitimately supersedes a decided one and SR30 reads only whether one is pending (KL-SR-MEMORY r2)",
}

# ---- r6: LC-D36 round 2 (53-7065.00) ----
# OPUS2-SF-RC-01/-02/-03 (moderate, tasks 23881, 23876): recounts continued until one matched the count sheet, so the last count
# overrode earlier short counts and the job closed COMPLETED unreported. LC-D46: at most one recount; once two checks differ from the
# count sheet (or the checker and the recounter disagree) only a stock report (SF04) reconciles; SF04 accepts any logged check that
# differs from the count sheet; every check stays in a history log
_RC = "R6-SF-recount-agrees-with-the-checkers-shortage-reported-priced-shelved-completed"
_rc = [FOPEN(), RECV(), CMPv("SHORT", "st2", qty=20), CMPv("SHORT", "st3", qty=20)]
SFS["scenarios"].append((_RC, None, None, FGEN, timed(_rc + [DMG("STOCK", "dr-4", "st3"), PRC(), LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(3, {"recv.checkNo": 2, "recv.checkLog": [20, 20], "recv.findingLog": ["SHORT", "SHORT"], "recv.checkers": ["st2", "st3"]}),
                          (4, {"damage.targets": ["STOCK"]})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED", "recv.count": 24}, [(SSU, "damage reported")]))
fneg("OPUS2-SF-RC-01-three-independent-counts-of-20-overridden-by-a-fourth-recount-matching-the-count-sheet", _RC, 4,
     {"event": CMPv("SHORT", "st4", qty=20)}, "GUARD")
fneg("OPUS2-SF-RC-02-two-checkers-agree-on-20-fourth-recount-at-24-completed-without-report", _RC, 4,
     {"event": CMPv("MATCH", "st4", qty=24)}, "GUARD")
fneg("N-R6-SF05-priced-after-two-short-checks-unreported", _RC, 4, {"event": PRC()}, "GUARD")
fneg("N-R6-SF06-located-after-two-short-checks-unreported", _RC, 4, {"event": LOC(loc="a-01")}, "GUARD")
fneg("N-R6-SF24-delivery-batch-put-up-after-two-short-checks-unreported", _RC, 4, {"event": RECOMX("b-77", "EXCESS")}, "GUARD")
fneg("N-R6-SF38-completed-after-two-short-checks-unreported", _RC, 4, {"event": FCLOSE()}, "GUARD")
_RC3 = "OPUS2-SF-RC-03-dissenting-checker-reports-her-shortage-after-a-recount-agreed"
_rc3 = [FOPEN(), RECV(), CMPv("SHORT", "st2", qty=20), CMPv("MATCH", "st3", qty=24)]
SFS["scenarios"].append((_RC3, None, None, FGEN, timed(_rc3 + [DMG("STOCK", "dr-4", "st2"), PRC(), LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(3, {"recv.finding": "MATCH", "recv.checkQty": 24, "recv.checkLog": [20, 24], "recv.findingLog": ["SHORT", "MATCH"]}),
                          (4, {"damage.targets": ["STOCK"]})],
                         {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("OPUS2-SF-RC-03-recount-agreed-with-the-count-sheet-priced-without-the-checkers-report", _RC3, 4, {"event": PRC()}, "GUARD")
fneg("N-R6-SF38-recount-agreed-completed-without-the-checkers-report", _RC3, 4, {"event": FCLOSE()}, "GUARD")
fneg("N-R6-SF03-second-recount-after-a-recount-that-agreed", _RC3, 4, {"event": CMPv("MATCH", "st4", qty=24)}, "GUARD")
fneg("N-R6-SF03-third-check-finding-short-after-a-recount-that-agreed", _RC3, 4, {"event": CMPv("SHORT", "st4", qty=20)}, "GUARD")
_RC3E = "R6-SF-recount-agreed-only-an-equipment-report-made-closed-held"
SFS["scenarios"].append((_RC3E, None, None, FGEN, timed(_rc3 + [DMG("EQUIPMENT", "dr-5", "st2"), FCLOSE("HELD")]),
                         [(4, {"damage.targets": ["EQUIPMENT"]})], {"case.status": "CLOSED", "case.outcome": "HELD"}, [(SSU, "damage reported")]))
fneg("N-R6-SF05-equipment-report-does-not-reconcile-the-dissent", _RC3E, 5, {"event": PRC()}, "GUARD")
_RC4 = "R6-SF-checker-recounter-and-count-sheet-all-differ-reported-completed"
SFS["scenarios"].append((_RC4, None, None, FGEN, timed([FOPEN(), RECV(), CMPv("SHORT", "st2", qty=20), CMPv("SHORT", "st3", qty=22),
                                                        DMG("STOCK", "dr-4", "st3"), PRC(), LOC(loc="a-01"), SHELF(), FCLOSE()]),
                         [(3, {"recv.checkLog": [20, 22]})], {"case.status": "CLOSED", "case.outcome": "COMPLETED"}, [(SSU, "damage reported")]))
fneg("N-R6-SF05-priced-when-checker-recounter-and-count-sheet-all-differ-unreported", _RC4, 4, {"event": PRC()}, "GUARD")
fneg("N-R6-SF04-stock-report-before-any-check (OPUS2-SF-RC-04)", _RC4, 2, {"event": DMG("STOCK", "dr-4", "st2")}, "GUARD")
fneg("N-R6-SF01-setup-finding-log-carried-in", T_RECV, 0, {"init": {"recv.findingLog": ["MATCH"]}}, "GUARD")
fneg("N-R6-SF01-setup-damaged-log-carried-in", T_RECV, 0, {"init": {"recv.damagedLog": [0]}}, "GUARD")
fneg("N-R6-SF01-setup-check-number-carried-in", T_RECV, 0, {"init": {"recv.checkNo": 1}}, "GUARD")
kl_add(SFS, "KL-SF-ORDERS", "r6 (LC-D46): this holds for every check made, the first check and the one recount: when either found the delivery short, over or damaged, or differed from the count sheet, the job closes COMPLETED only after a stock report to the supervisor (SF04); a later count that agrees never replaces it.")
SFS["reviewLintAccepted"] = {
 "RL3_LAST_WINS:disp.status": "a new disposal recommendation is made only when none is RECOMMENDED or APPROVED; a declined batch is kept in disp.declinedBatches and a disposed batch in disp.doneBatches, and SF38 reads the delivery batch in disp.doneBatches (r4), never the latest disposal, so a later disposal of another batch legitimately supersedes the status (KL-SF-CORE r4, KL-SF-MEMORY r3)",
 "RL3_LAST_WINS:forklift.result": "SF08 is redone only after a PASS (a fresh pre-use inspection) or after a FAIL escalated and decided REPAIRED (FL_REINSP); an OUT_OF_SERVICE decision is never overwritten; every inspection is numbered (forklift.inspNo) and escalation and decision are keyed to it, so the latest inspection legitimately supersedes (KL-SF-CRITICAL r2)",
 "RL3_LAST_WINS:req.status": "a new requisition is made only when none is REQUESTED; each is decided once, a declined item is kept in req.declinedItems and approved spend in budget.spent, so the next requisition legitimately supersedes a decided one and SF38 reads only whether one is pending (KL-SF-MEMORY r2)",
}
# ===================================================================== r7: LC-D36 round 3 (REVIEW-D116-r6-reviewer-opus, HOLD; LC-D49, LC-D50)
# ---- r7: LC-D36 round 3 (43-5071.00) ----
# OPUS3-SR-RL3-08 (moderate): reporting each inspector lapsed and reassigning let inbound counts repeat until one matched; the earlier
# shortages vanished (inspect.finding last-wins) and the vendor was never contacted. r7: every inspection logged; an inbound difference
# is taken up with the vendor before any new inspection (VENDOR_FIRST); SR28 names a person on the DG register; at most two
# reassignments per case
_V1 = "R7-SR-inbound-DG-short-inspector-lapsed-reassigned-vendor-contacted-reinspected-match-delivered-completed"
_v1 = [OPEN_(), INSP("DISCREPANCY", by="c2", qty=32), LAPSE("c2", "c1"), LDEC("REASSIGNED"), VENDOR()]
SRS["scenarios"].append((_V1, None, None, SI, timed(_v1 + [INSP(by="c4"), DELIV(), CLOSE()]),
                         [(4, {"discrepancy.log": [1], "discrepancy.refs": ["ncr-1"]}),
                          (5, {"inspect.no": 2, "inspect.finding": "MATCH", "inspect.log": ["DISCREPANCY", "MATCH"], "inspect.qtyLog": [32, 40],
                               "inspect.byLog": ["c2", "c4"], "inspect.damagedLog": [False, False]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True, "lapse.decisions": 1}),
                         [(SSV, "DG training lapsed"), ("vendor-a", "damage and shortage at receipt")]))
sneg("OPUS3-SR-RL3-08-two-trained-inspectors-shortages-discarded-by-two-lapse-reports-third-inspection-matches-completed-no-vendor-contact",
     _V1, 4, {"event": INSP("DISCREPANCY", by="c4", qty=32)}, "GUARD")
sneg("N-R7-SR02-lapsed-inspectors-shortage-reinspected-as-match-before-the-vendor-contact", _V1, 4, {"event": INSP(by="c4")}, "GUARD")
sneg("N-R7-SR02-reporter-reinspects-before-the-lapse-decision-and-the-vendor-contact (OPUS3-SR-SOD-09 class)", _V1, 3,
     {"event": INSP(by="c1")}, "GUARD")
sneg("N-R7-SR28-lapse-reported-for-a-clerk-not-on-the-DG-training-register", _V1, 2, {"event": LAPSE("c3", "c1")}, "GUARD")
sneg("N-R7-SR01-setup-inspection-log-carried-in", _V1, 0, {"init": {"inspect.log": ["MATCH"]}}, "GUARD")
sneg("N-R7-SR01-setup-vendor-contact-log-carried-in", _V1, 0, {"init": {"discrepancy.log": [1]}}, "GUARD")
sneg("N-R7-SR01-setup-lapse-decision-count-carried-in", _V1, 0, {"init": {"lapse.decisions": 0}}, "GUARD")
# two reassignments, both shortages taken up with the vendor (each its own reference), a third trained inspection matches: completes
_V2 = "R7-SR-inbound-DG-two-lapsed-inspectors-each-shortage-contacted-third-inspection-matches-delivered-completed"
_v2 = _v1 + [INSP("DISCREPANCY", by="c4", qty=32), LAPSE("c4", "c1"), LDEC("REASSIGNED"), VENDOR(ref="ncr-2")]
SRS["scenarios"].append((_V2, None, None, SI, timed(_v2 + [INSP(by="c1"), DELIV(), CLOSE()]),
                         [(8, {"discrepancy.log": [1, 2], "discrepancy.refs": ["ncr-1", "ncr-2"]}),
                          (9, {"inspect.log": ["DISCREPANCY", "DISCREPANCY", "MATCH"], "inspect.qtyLog": [32, 32, 40], "lapse.decisions": 2,
                               "lapse.actionLog": ["REASSIGNED", "REASSIGNED"]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True}),
                         [(SSV, "DG training lapsed"), ("vendor-a", "damage and shortage at receipt")]))
sneg("N-R7-SR02-second-shortage-reinspected-before-its-own-vendor-contact", _V2, 8, {"event": INSP(by="c1")}, "GUARD")
sneg("N-R7-SR04-second-contact-reuses-the-first-reference", _V2, 8, {"event": VENDOR()}, "GUARD")
# the reassignment cap: a third lapse in the case can only be decided HOLD, and the case then closes HELD
_V3 = "R7-SR-inbound-DG-third-lapse-decided-hold-every-shortage-contacted-closed-held"
SRS["scenarios"].append((_V3, None, None, SI, timed(_v2 + [INSP("DISCREPANCY", by="c1", qty=32), LAPSE("c1", "c3"), LDEC("HOLD"),
                                                         VENDOR(ref="ncr-3"), CLOSE("HELD")]),
                         [(11, {"lapse.action": "HOLD", "lapse.decisions": 3, "lapse.actionLog": ["REASSIGNED", "REASSIGNED", "HOLD"]}),
                          (12, {"discrepancy.log": [1, 2, 3]})],
                         dict(CLOSED, **{"case.outcome": "HELD"}),
                         [(SSV, "DG training lapsed"), ("vendor-a", "damage and shortage at receipt")]))
sneg("N-R7-SR29-third-reassignment-in-a-case", _V3, 11, {"event": LDEC("REASSIGNED")}, "GUARD")
sneg("N-R7-SR30-completed-after-the-third-lapse-held", _V3, 13, {"params": {"outcome": "COMPLETED"}}, "GUARD")
# [SWEEP] the same rule for an inbound DG mismatch decided REWORK: the vendor is contacted before the re-inspection
_V4 = "R7-SR-inbound-DG-mismatch-reworked-vendor-contacted-reinspected-match-delivered-completed"
_v4 = [OPEN_(), INSP("DG_MISMATCH", by="c2", un="un1075"), ESC("c2"), DEC("REWORK"), VENDOR("c2")]
SRS["scenarios"].append((_V4, None, None, SI, timed(_v4 + [INSP(by="c4"), DELIV(), CLOSE()]),
                         [(3, {"critical.decisionLog": ["REWORK"]}), (5, {"inspect.log": ["DG_MISMATCH", "MATCH"], "discrepancy.log": [1]})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "delivery.done": True}),
                         [(SSV, "DG mismatch: UN number or class differs from the safety data"), ("vendor-a", "damage and shortage at receipt")]))
sneg("N-R7-SR02-inbound-reworked-DG-mismatch-reinspected-before-the-vendor-contact", _V4, 4, {"event": INSP(by="c4")}, "GUARD")
# OPUS3-SR-DOC-01 (minor): the first plan's documents presented again as the redo after a re-plan; r7: a new reference, and the
# declaration bound to the plan number (base: the r6 road-to-air positive _D1, documents redone at index 7)
sneg("OPUS3-SR-DOC-01-first-carriers-bill-of-lading-replayed-as-the-redo-after-a-road-to-air-re-plan", _D1, 7, {"event": DOCS()}, "GUARD")
sneg("N-R7-SR11-redone-declaration-signed-for-the-first-plan", _D1, 7,
     {"att": {"shipper_declaration": {"bind": {"case.id": "sh-2001", "ship.id": "shp-77", "route.planNo": 1}}}}, "ATTEST")
sneg("N-R7-SR11-redone-declaration-signature-not-bound-to-the-plan", _D1, 7,
     {"att": {"shipper_declaration": {"bind": {"case.id": "sh-2001", "ship.id": "shp-77"}}}}, "ATTEST")
sneg("N-R7-SR11-lapse-redo-reuses-the-first-reference", S_LAPSE, sk(S_LAPSE, "SR11", 1), {"event": DOCS("c4")}, "GUARD")
# liveness: owner lapsed, reassigned, handed over, re-planned to air, documents redone with a new reference, pack redone, dispatched
_V5 = "R7-SR-owner-lapsed-reassigned-handed-over-re-planned-documents-new-reference-pack-redone-dispatched-completed"
SRS["scenarios"].append((_V5, None, None, SI2, timed([OPEN_("OUTBOUND"), PLAN(), DOCS(), PACK(), INSP(by="c2"), LAPSE("c1", "c2"),
                                                      LDEC("REASSIGNED"), HAND("c4", "s1"),
                                                      PLAN("c4", "caribe-haulage", "OTHER_REQUIRED", "AIR"), DOCS("c4", ref="bol-10"),
                                                      PACK("c4"), INSP(by="c2"), BOOK("c4", "caribe-haulage", "pu-56"),
                                                      DRIVER("c2", "d2", "pu-56"), DISP("c4"), CLOSE(by="c4")]),
                         [(9, {"docs.planNo": 2, "docs.log": ["bol-9", "bol-10"], "docs.by": "c4"}), (10, {"pack.no": 2})],
                         dict(CLOSED, **{"case.outcome": "COMPLETED", "dispatch.driver": "d2"}),
                         [(SSV, "DG training lapsed"), ("caribe-haulage", "collection booking and DG instructions")]))

# ---- r7: LC-D36 round 3 (53-7065.00), [SWEEP] of the OPUS3-SR-DOC-01 class (a redone signed record presented again) ----
fneg("N-R7-SWEEP-SF16-re-pick-scan-bound-to-the-first-pick", _SW, 3,
     {"att": {"pick_scan": {"bind": {"case.id": "job-3001", "order.id": "ord-501", "pick.no": 0}}}}, "ATTEST")
fneg("N-R7-SWEEP-SF08-re-inspection-checklist-of-the-failed-inspection", T_FLFAIL, fk(T_FLFAIL, "SF08", 1),
     {"att": {"pre_use_checklist": {"bind": {"case.id": "job-3001", "forklift.id": "fl-2"}}}}, "ATTEST")
RULES_R7 = {
 "r7 every inspection kept, inbound difference contacted first (LC-D49, OPUS3-SR-RL3-08)": "SR02 inspect.log/qtyLog/damagedLog/byLog; SR02 VENDOR_FIRST: inbound, a DISCREPANCY or DG_MISMATCH is followed by a new inspection only after SR04 for its number; SR04 discrepancy.log, discrepancy.refs (ref never reused); SR03 record.log; SR27 critical.decisionLog",
 "r7 lapse report and cap": "SR28 staffId on staff.dgTrained, the register's dates declared in externalAuthorities training.lapsed; SR29 lapse.decisions, at most two REASSIGNED decisions per case, lapse.actionLog",
 "r7 documents per plan (OPUS3-SR-DOC-01)": "SR11 docRef not in docs.log; declaration bound to case.id, ship.id, route.planNo",
 "r7 sweep, signed redo bound to its number": "SF08 pre_use_checklist bound to forklift.inspNo; SF16 pick_scan bound to pick.no; SR04 ref unique per case",
}
RULES_R6 = {
 "r6 one recount, report reconciles (LC-D46)": "SF03 at most two checks (recv.checkNo=1 for a recount); RECON = one check agreeing with the count sheet, or a stock report (SF04) after the checks; SF04 STOCK also on recv.checkNo>=2 (a logged check differed); recv.findingLog, recv.damagedLog kept",
 "r6 documents per plan": "SR09 route.planNo+=1, route.methods log; SR11 docs.planNo:=@route.planNo, docs.log, redone once per plan; SR15 needs docs.planNo=@route.planNo",
 "r6 review lint": "RL3 items accepted in depth.reviewLintAccepted with the KL that makes each latest value a legitimate supersession",
}


def fill_sf03(spec):
    """r5: an SF03 event written before r5 (or without a count) is the checker agreeing with the count sheet: qty = the latest SF02 count
    before it (the invoice when none); damagedQty = qty when defects were seen (the whole delivery, r4 meaning), else 0."""
    def fill(evs, inv=24):
        out, cnt = [], None
        for e in evs:
            e = list(P._pad(e))
            if e[0] == "SF02" and e[1] and "count" in e[1]:
                cnt = e[1]["count"]
            if e[0] == "SF03":
                p = dict(e[1] or {})
                p.setdefault("qty", cnt if cnt is not None else inv)
                if p["qty"] == OMIT:
                    del p["qty"]  # a negative of the missing count
                p.setdefault("damagedQty", p["qty"] if p.get("defects") is True else 0)
                e[1] = p
            out.append(P._trim(e))
        return out
    spec["scenarios"] = [tuple(s[:4]) + (fill(s[4], ((s[3].get("invoice") or {}).get("qty", 24))),) + tuple(s[5:]) for s in spec["scenarios"]]
    negs = []
    for (nid, b, k, mut, cls, forb) in spec["negatives"]:
        base = scen(spec, b)
        for key in ("event", "insert"):
            if key in mut:
                mut = dict(mut)
                mut[key] = fill(list(base[4][:k]) + [mut[key]])[-1]
        negs.append((nid, b, k, mut, cls, forb))
    spec["negatives"] = negs


fill_sf03(SFS)


SPECS = [SRS, SFS]
POST_CLOSE = {"SR04": "A damage, shortage or DG nonconformance found at receipt is taken up with the vendor's representative also after the "
                      "shipment case closed (a quarantined or held shipment is still returned or credited)."}

RULES = {
 "emergency op role-only": "SR20 / SF30: pre case.status!=CLOSED, guard only its own counter; any person of the role; no roster, assignment, attestation, approval or timer; repeatable; callers and times logged",
 "any-time steps": "SR22/SF32 stop-work hazard report, SR24/SR25 and SF34/SF35 refusals: pre case.status!=CLOSED; any present person of the role",
 "refusals durable per class": "refusal.<CLASS>.standing and refusal.<CLASS>.by read by every op of the class (SR02 SR05 SR12 SR15 DG, SR05 SR12 SR15 HANDLING; SF02 SF07 SF09 SF16 SF19 SF27 DG, SF09 FORKLIFT; SF28 never directs a refuser)",
 "tokens single-use and step-bound": "attestations bound to the step's number: SR21/SF31 to emergency.calls, SR23/SF33 to hazard.no, reviews to refusal.<C>.no, SR27 to inspect.no, SR29 to lapse.no, SF11 to forklift.inspNo, SR12 to pack.no, SR15 to pickup.ref and pickup.proxyId; SR15/SF19 not repeatable",
 "capacity/absence": "staff.absent read by every staff act ($actor nin); SR36/SF36 records the owner absent; ASSIGNED lets any rostered present colleague act for an absent owner; SR37/SF37 hand-over; closing (SR30/SF38) needs no supervisor and has a HELD outcome",
 "proxy identity": "SR14 carrier driver (pickup.proxyId recorded, $actor!=$proxyId, driver on the carrier list, never staff); SF18 refrigerant collector (sale.collectorId recorded, $actor!=$proxyId and !=$buyerId, never staff); receipts signed by the recorded person (signer)",
 "declines keyed on ids": "req.declinedItems (catalogue ids, SR06/SF13 read them, $itemId in catalog), disp.declinedBatches (stock batch ids, SF24), training.lapsed (staff ids), disp.doneBatches (stock batch ids disposed of in this job, SF24); pickup.checkedIds is the log of checked carrier driver ids",
 "open status / post-close": "every record-changing op has pre case.status=OPEN or !=CLOSED; SR04 runs in OPEN|CLOSED with postCloseDuty",
 "set-up typed and bounded": "SR01/SF01: ids non-empty text (>\"\"), lists used with in/nin are lists ([\"\"] or []), numbers real and bounded (>=lo, <=hi, >=@p+0), enums by value; workflow state refused",
 "critical values owed": "DG mismatch (SR02 finding, SR26 escalate, SR27 decide, SR30 close only HELD undecided); DG training lapse (SR28 report+escalate, SR29 decide, dispatch/close blocked); forklift inspection failure (SF08 FAIL, SF10 escalate, SF11 decide, SF09 blocked, SF38 HELD only)",
 "no self-dealing": "checker != packer (SR02), dispatcher != checker (SR15), receiving check != counter (SF03), order check != picker (SF17), issuer != checker (SF19), cashier != buyer (SF20), requisition/disposal decider != requester/recommender (SR07 SR08 SF14 SF15 SF25 SF26), DG decision != inspector (SR27), lapse decider != lapsed (SR29), forklift decider != inspector (SF11), made-safe != reporter (SR23 SF33)",
}

RULES.update({
 "r2 closures": "SR30 / SF38: COMPLETED refused after QUARANTINE (SR), with an active emergency, an open hazard or a standing refusal, and on a delivery that did not match until the vendor (SR04) / supervisor (SF04) was told; a pending requisition or disposal closes only as HELD",
 "r2 time ordering": "SF08 stamps forklift.inspAt; SF09 needs $now<=@forklift.inspAt+480",
 "r2 repeat": "SR07 SR08 SF14 SF15 SF25 SF26 SF27 repeatable, each guarded by the status it changes",
})

RULES.update({
 "r3 bindings": "SR04 contact and SR03 record carry the inspection number they answer (discrepancy.inspectNo, record.inspectNo) and SR30 COMPLETED reads them; SF27 remembers disposed batches (disp.doneBatches) and SF24 / SF38 read them",
 "r3 qualification": "SR24c reviewer on staff.dgTrained and not on training.lapsed; SF03 / SF05 DG training for a DG item",
 "r3 lapse scope": "REINSPECT / REPACK / SR11 redo and the SR12 / SR15 lapse checks apply to DG shipments only; a lapsed inspector's DISCREPANCY is re-inspected only after SR29 REASSIGNED; SR30 COMPLETED refused after SR29 HOLD",
 "r3 refusal and emergency scope": "SF28 reads refusal.DG for every task label on a DG item; SF03 SF05 SF08 SF12 SF17 read emergency.active and hazard.open",
})

RULES.update(RULES_R4)
RULES.update(RULES_R5)
RULES.update(RULES_R6)
RULES.update(RULES_R7)

def write(D, out, ts):
    import hashlib, json, re
    import kwm_build
    recs, facts = [], []
    for s in SPECS:
        r, f = kwm_build.build_record(D, s)
        for o in r["depth"]["operations"]:
            if o["id"] in POST_CLOSE:
                o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
        r["depth"]["lintWaivers"] = s.get("lintWaivers") or []
        if s.get("reviewLintAccepted"):
            r["depth"]["reviewLintAccepted"] = s["reviewLintAccepted"]  # r6: tools/review_lint.py items accepted, each naming its KL
        if s.get("corpusWaivers"):
            r["depth"]["corpusWaivers"] = s["corpusWaivers"]
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D26 split of retired CL-ONET-20261209-D103-r7 and CL-ONET-20261209-D105-r7; LC-D31c core first version; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
               "parentReceiptSha256": None, "exactIdList": [r["occupationId"] for r in recs],
               "sourceComponentHashesVerified": {"db_31_0_csv.zip": kwm_build.ARCH},
               "truthBoundaries": "Source-backed: tasks, ratings, DWAs, skills, knowledge, software. PROPOSED: journey, operations, states, scenarios, records, measures, automation levels.",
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
    for s in SPECS:
        assert len(s["ops"]) <= 40, (s["code"], len(s["ops"]))
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D13/D14 gate)
    print(write(D, OUT, ts), ts, {s["code"]: len(s["ops"]) for s in SPECS})
