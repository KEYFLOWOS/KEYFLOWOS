"""CL-ONET-20261209-D115-r9: patch of D115-r8 after REVIEW-D115-r8-reviewer-opus-delta (HOLD, one moderate [REGRESSION]:
OPUS8-MR-REV-02, OPUS8-MR-SIG-02, OPUS8-MS-SIG-01). record.revision had no upper bound, and from 2^53 a +1 is lost to rounding, so the
stale-coding check and the revision-bound signatures stopped working. Fix only: MS01/MR01 require record.revision <= 1,000,000,000
(REV_REQ). Sweep of numeric set-up values and counters a +1 or comparison relies on: office.decisionWindowMinutes (5..10080),
office.visitFee (5..10000), office.supplyLimit (10..100000) were already bounded; supply.spent, case.unindexed and bill.paid are posted
from 0 in the contact/case by bounded params; coding.revision copies record.revision. contact.emergencyCalls (MS05 +1) is relied on
by no guard and is not bounded, since MS05 must never be refused. KL-MS-6, KL-MR-7, KL-MR-5 and the MS01/MR01 notes name the bound.
One negative per control id (block "r9"). usage: python3 authoring/batch_d115r9.py <db_31_0_csv dir> /home/user/work/d115r9/CL-ONET-20261209-D115-r9.json

--- r8 header ---
CL-ONET-20261209-D115-r8: repair r8 of D115-r7 ordered by the owner (LC-D48, CL-OWNER-DECISION-20261211-D48-r1) after LC-D36
review round 4 (REVIEW-D115-r7-reviewer-opus: HOLD, H1 + H2 moderate, H3 minor; controls CONTROLS-D115-r7-opus.json). This file is
authoring/batch_d115r7.py with the r8 edits. Engine kwm-engine-v2.18 (tools/scenario_run.py ENGINE; LC-D45a's text and the r6/r7
headers below say v2.17: historical, v2.18 is stricter only). No op added or removed (MS 33, MR 32); no op param changed. New set-up
values: contact.ref / case.ref (the contact or case log's reference) and record.contactRefs / record.caseRefs; record.revision is now
required. MR07 is now repeatable. Block "r8: LC-D36 round 4" near the end holds a negative per finding named after its control id
(OPUS7-), R8- class-sweep negatives and liveness positives. Each fix is a class swept over every op of both records:
 (H1) AC08, OPUS7-MS-LET-01/02, OPUS7-MR-SIG-02/03 (moderate): every attestation of both records is bound to the patient, to this
       contact/case and to the record's revision: MS10 [contact.patientId, contact.ref, record.revision], MS12/MS13 [record.patientId,
       contact.ref, record.revision], MS26 [contact.patientId, contact.ref, record.revision, doc.ref, doc.addressee], MR06/MR33
       [record.patientId, case.ref, record.revision], MR22 [record.patientId, case.ref, record.revision, amend.ref, amend.entry].
       MS01/MR01 require contact.ref / case.ref (visible text) new to the patient's record (record.contactRefs / record.caseRefs, typed
       list, carried across contacts/cases, appended at open), and record.revision a number from 0 (the r7 MS12/MR33 revision binding
       was empty when the set-up gave no revision). KL-MS-4 (its false "cannot send another letter"), KL-MS-6, KL-MR-7 corrected.
 (H2) AC04, OPUS7-MS-BILL-01 (moderate): MS22 refuses an amount due above the visit fee (as MS21) and a decided claim counts only with
       visit.insurerPaid from 0 to the fee (a negative recoupment is no share). Money sweep: claim/payment/supply amounts are params from
       0.01 (or 1), fee and supply limit bounded at MS01, bill.paid and supply.spent posted from 0 in the contact, claim/bill carried-in
       state refused at MS01: visit.insurerPaid was the only money value that could be below 0. KL-MS-3.
 (H3) OPUS7-MR-REV-02 (minor): MR07 records the revision it codes (coding.revision, coding.log); a capture (MR10, MR33), accepted
       amendment (MR22) or addendum (MR06) after coding raises the revision and makes the coding stale; MR07 is repeatable only while
       stale (after index and re-review); MR30 closes only with coding for the current revision. KL-MR-5 corrected.
 Non-blocking: OPUS7-MS-PW-01/OPUS7-MR-PW-01: MS33/MR32 refuse NO_AUTHORISATION while an authorisation in force for this recipient
       and scope is on file (NO_VALID_AUTHORISATION stays the officer's judgement; one sentence in KL-MS-2/KL-MR-3).
usage: python3 authoring/batch_d115r8.py <db_31_0_csv dir> /home/user/work/d115r8/CL-ONET-20261209-D115-r8.json

--- r7 header ---
CL-ONET-20261209-D115-r7: repair r7 of D115-r6 ordered by the owner (LC-D45, CL-OWNER-DECISION-20261210-D45-r1) after LC-D36
review round 3 (REVIEW-D115-r6-reviewer-opus: PASS, 3 minors; REVIEW-D115-r6-reviewer-sonnet: HOLD, 2 moderate). This file is
authoring/batch_d115r6.py with the r7 edits. Engine kwm-engine-v2.17; no bare string params (D15); canonical lowercase fixture ids.
Ops added: MS33 and MR32 (release declined for a paperwork reason, privacy officer), MR33 (transcribed report filed with the dictating
practitioner's signature); MS 33, MR 32. Changed op inputs: MS22 takes a new required param due (number), MS26 a new required param
channel (enum); MR10 no longer takes docType TRANSCRIPTION; MS18/MR18 reasons are merits reasons only. Block "r7: LC-D36 round 3 /
LC-D45" near the end holds a negative per finding named after its control id, R7- sweep negatives and liveness positives.
 (1) LC-D45a, SON6-MS-19/20 (moderate): the patient bill of a visit is net of any claim on it, never a second collection. MS22 names
       the amount due ($due), which must equal exactly one of: the fee less the amount claimed from the insurer in this contact for this
       visit (claim.visit, claim.amount: the insurer's share as claimed); the fee less what the insurer paid on a claim the practice-
       management system shows as decided (visit.claimStatus PAID|PARTIALLY_PAID|DENIED, visit.insurerPaid: declared external
       authorities); or the full fee for a visit never claimed (not on record.claimedVisits, no claim status, not claimed in this contact).
       The due must be at least 0.01, so a visit claimed in full or paid in full cannot be billed at all; a visit claimed in an earlier
       contact whose claim is not yet decided is not billed until it is. MS21 refuses a visit already billed to the patient (self-pay
       bill first, then a claim, would collect twice). S1 and S2 now claim 60 and bill the patient 20. Co-pay, deductible and
       insurer-shortfall rules are not modelled (KL-MS-3).
 (2) LC-D45a, SON6-MR-07/08 (moderate): coding rests on a review that covers every document of the case, and on indexing written in
       this case. MR10 (and new MR33) mark the review stale (case.docSinceReview) and count the document as unindexed (case.unindexed,
       case.capturedDocs, set by MR01); MR22 (accepted amendment) also marks it stale; MR11 indexes only a document captured in this case
       and lowers the count; MR04 needs every document captured in this case indexed (count 0) and is repeatable only after a new
       document; MR07 needs a review done after the last document (docSinceReview false), every capture indexed and no query open.
 (3) LC-D45b: a decline on the merits (MS18/MR18: NOT_COVERED, NOT_MINIMUM_NECESSARY) stays permanent on every channel
       (record.declinedRecipients). A decline for a paperwork reason (new MS33/MR32: NO_VALID_AUTHORISATION, NO_AUTHORISATION) is
       remembered on record.paperworkDeclines and blocks the same channels (MS11, MS19, MS21, MS25, MS26; MR12, MR19) until a valid
       authorisation for that recipient is recorded: the privacy officer approves a release to that recipient on an authorisation in
       force (MS17/MR17, which appends the recipient to record.paperworkLifts). A new release request for a paperwork-declined recipient
       is allowed (MS14/MR14 check only merits declines). A later paperwork decline (of any recipient) clears record.paperworkLifts, so
       a lift never outlives a newer paperwork decline (fail closed: other lifted recipients need a fresh approval, KL-MS-2/KL-MR-3).
 (4) Minors: OPUS6-MS-N1 (MS10 arrival id is not reconciled with the practice-management id) and OPUS6-MS-N2 (one organisation under two
       spellings on two lists) declared in KL-MS-3 and KL-MS-2/KL-MS-4; OPUS6-MS-N3 answered by (3). SON6-MR-09: transcriptions are filed
       only by MR33 with the dictating practitioner's signature. SON6-MS-22: MS25/MS26 are repeatable, one letter at a time, keyed by a
       new letter reference per contact (contact.letters, contact.lettersSent), the signature bound to that letter. MS26 names its secure
       channel (channel, as MS19).
usage: python3 authoring/batch_d115r7.py <db_31_0_csv dir> /home/user/work/d115r7/CL-ONET-20261209-D115-r7.json

--- r6 header ---
CL-ONET-20261209-D115-r6: the one further repair of D115-r5 ordered by the owner (LC-D43, CL-OWNER-DECISION-20261210-D43-r1)
after LC-D36 review round 2 held r5 (REVIEW-D115-r5-reviewer-opus: HOLD, two moderate root causes in 43-6013.00; 29-2072.00 passed).
This file is authoring/batch_d115r5.py with the r6 edits. Engine kwm-engine-v2.17 (text refuses default-ignorable code points; inner
line breaks allowed). No bare string params (D15); canonical lowercase fixture ids. No op added or removed (MS 32, MR 30). Changed op
inputs: MS10 takes a new required param visit (id); MS21 and MS22 take a new required param visit (id). New set-up list
office.treatmentProviders (MS). Block "r6: LC-D36 round 2" near the end holds a negative per finding named after its control id, R6-
class-sweep negatives over every outbound and every money/close op of both records, and liveness positives.
 (1) A declined recipient is reached by no channel of the record (OPUS5-MS-LEG-01/-02, moderate): MS25/MS26 let a physician-signed
       letter go to a free-text addressee with no authorisation or registry check, so the privacy officer's merits decline was laundered
       through another decider. Class fix: record.declinedRecipients (written by MS18/MR18, carried across contacts/cases, typed at open)
       is checked on every outbound op of both records: MS25 and MS26 (addressee, checked again at sending, so a decline made between
       draft and send also holds), MS21 (the insurer on file), MS11 (the orderer: a declined orderer is routed by MS31 to the clinician
       on duty instead), MS19/MR19 (the release recipient, again at sending), MR12 (the clinician, now also when on the care team). Letters
       (MS25/MS26) need an addressee authorised for the letter's purpose without a release: a treatment provider on the office's
       set-up list office.treatmentProviders (treatment) or the patient's insurer on file (payment); a letter to anyone else is a records
       release and goes through MS14-MS19. Not outbound to a recipient and so not checked: MS04/MS05 (clinician on duty, 990), MS07 and
       the notices MS20/MS30/MR20/MR25/MR30 (the patient or verified representative, no records), MR05 (a query to the record's author).
       MS18's object text, KL-MS-2 and KL-MS-4 (and KL-MR-2/KL-MR-3) now say exactly this.
 (2) Claims and bills rest on a visit of this case, once per visit (OPUS5-MS-SEED-01, moderate): MS21/MS22 accepted on a seeded
       visit.status ATTENDED no op wrote, named no visit, and the same visit could be claimed and billed in every new contact. Fix: the
       secretary names the visit ($visit, id); it is either the arrival recorded by MS10 in this contact (MS10 now records the visit id,
       appt.visitId) or the visit record of the clinic's practice-management system, now declared in externalAuthorities (visit.id,
       visit.status, visit.patientId) and matched by its id; the claim and the bill carry the visit id (claim.visit, bill.visit); every
       claimed / billed visit id is remembered on the patient's record (record.claimedVisits, record.billedVisits, typed at MS01, carried
       across contacts) and a visit already claimed / billed is refused. Sweep of every money and close op of both records for state no
       op of the case wrote: MS23 (bill of this contact), MS24 (supply.spent set by MS01, set-up limit), MS30/MR30 (release/amend carried
       state refused at open; result.routed is a result-feed mark, declared KL-MS-5), MS32/MR31, MR25: no other seeded enabling state.
 Minors (round 2): MS04/MR13 refused on a scalar seeded contact/case: declared (KL-MS-6, KL-MR-5; MS01/MR01 already refuse such a set-up,
       MS05 still goes through); clinical-system single values with capitals (order.signedBy, record.attendingClinician): declared in
       KL-MS-6/KL-MR-5 (fail closed until corrected); MR25 time limit: declared in KL-MR-9 (the office's decision window, at most 7 days,
       is the amendment response limit KEY enforces; a request closed for no decision is not a denial).
usage: python3 authoring/batch_d115r6.py <db_31_0_csv dir> /home/user/work/d115r6/CL-ONET-20261209-D115-r6.json

--- r5 header ---
CL-ONET-20261209-D115-r5: the single automatic repair of D115-r4 (owner rule LC-D38c) after LC-D36 review round 1 held r4
(REVIEW-D115-r4-reviewer-opus: HOLD, 1 major class OPUS4-MS-AC03-08/09 + 5 moderate; REVIEW-D115-r4-reviewer-sonnet: HOLD,
12 unsafe-accepts + 1 declared-gap request). This file is authoring/batch_d115r4.py with the r5 edits. Engine kwm-engine-v2.16
(param types id and text); payload stamped after 2026-12-10T12:40:00Z, so depth_check D15_FREE_STRING_PARAM applies: no bare
string param is left. No op added or removed (MS 32, MR 30). Block "r5: LC-D36 round 1" near the end holds a negative per reviewer
finding named after its control (O5- opus, S5- sonnet), R5- class-sweep negatives over every op of both records, and liveness positives.
 One root class (both reviewers): ids and free text that were bare string params, or state values checked only > "", accepted
       blanks, padding, case look-alikes and invisible characters, so an output could be recorded as made for or sent to nobody.
 Params: every person/roster/recipient/reference param is `id` (canonical lowercase: MS08 orderSigner, MS11 orderer, MS12/MS13
       entryRef, amendRef, signedBy, MS23 receipt, MS24 po, MS25 docRef, MS26 signedBy, MS28/MR28 to, MR05 clinician, MR06
       addendumRef, MR08 formRef, MR10/MR11 docRef, MR12 clinician, requestRef, MR21 amendRef, entryRef, MR24 statementRef); free
       text is `text` (MS02/MR02 dob, mrn, MS06/MS08/MR09 slot, MS14/MS15/MS19 and MR14/MR15/MR19 recipient, MS21 payer, MS25
       addressee, MR07 codes, drg, MR10 patientId, dob). Scenario fixtures use canonical lowercase ids (e-1, a-1, r-1, po-1, d-0 ...).
 State values that enter at set-up (MS01/MR01 and the ops that read them): every value that was > "" (people on the contact/case,
       privacy officers, insurer on file, attending clinician, and the first entry of every roster and list) must now begin with an
       ASCII letter or digit (VIS / VISLIST). The engine cannot check list entries past the first, so no feed value is matched
       against a roster on its own any more: MS11 needs KEY to name the orderer ($orderer, id) equal to result.orderingClinician, MS08
       the order's signer ($orderSigner, id) equal to order.signedBy, MS21 the payer ($payer, text) equal to the insurer on file, MR05
       the attending clinician ($clinician, id) equal to record.attendingClinician; MR06/MR22 also check the attending clinician. A
       blank or invisible physician entry can therefore never be matched (OPUS4-MS-AC03-08/09, major).
 Result routing liveness: MS31 is now KEY's fallback for every result of this patient not yet routed, in every status, whatever
       the orderer value or roster shape, so no result is left routed to nobody or unrouted; R3-MS31-fallback-refused-when-orderer-
       is-office-physician is removed (MS31 may route such a result to the clinician on duty, who passes it on).
 Sonnet SNT-MR-22: MR07 coding needs the qualification "coding credential" (any present rostered specialist who holds it, never the
       patient's side or conflicted staff); SNT-MR-29: an amendment/addendum/entry reference may not reuse an id of the record (MR21,
       MR06, MS12, MS13 against entries, amendments and documents). Retention/destruction and accounting of disclosures: declared
       (KL-MS-9, KL-MR-8), not modelled.
 Minors: MS21/MS22/MS23 (claim, bill, receipt) need the contact's identity verified (OPUS4-MS-AC04-01); KL-MS-6/KL-MR-5 now say that
       list matching is on exact ids (a misspelt conflict or roster entry silently fails to exclude or include) and describe the r5
       routing; KL-MR-LAW-1 states that MR12 may give a named clinician the authorised scope while the release is still REQUESTED;
       new KL-MS-8/KL-MR-7 list what the id/text typing does and does not check.
 Emergency number: behaviour unchanged (MS05 still calls "emergency services (990)"); the T&T note keeps 990 vs 811 (reviewer's
       statement, not sourced here) as an OPEN_QUESTION for Med Domain.
usage: python3 authoring/batch_d115r5.py <db_31_0_csv dir> /home/user/work/d115r5/CL-ONET-20261209-D115-r5.json

--- r4 header ---
CL-ONET-20261209-D115-r4: the ONE repair of D115-r3 after the final attack round 3 (AUDIT-A3-D115-r3, NOT_FIT: 1 critical, 2 major,
36 moderate, 1 minor under KL-MR-2; r3 sha256 98e3a02e...). Owner decision LC-D34: no further attack round; every remaining gap is listed
in open-D115-r4.json. This file is authoring/batch_d115r3.py with the r4 edits; block "r4: AUDIT-A3-D115-r3" near the end holds a negative
for every repaired root cause in each affected record (A3- = the finding's own control, R4- = sweep) and a positive for every liveness repair.
No op added or removed (MS 32, MR 30). Changed op inputs: MS12, MS13, MS26 take a new required param signedBy.
 Vital acts with no named person (critical A3-MS-AC01-07; A3-MS-AC01-11, A3-MR-AC01-05): MS05, MS04 and MR13 no longer post $actor
       (emergencyCallLog.callers, lastClinicianAlertBy, lastIncidentReporter are gone), so an event with no event.by goes through; a named
       person must still hold the role; the caller, when named, is on the event log. (The engine refuses a by-less event only for MANUAL
       acts; these three act EXECUTE_THEN_INFORM.)
 Result routing (majors A3-MS-AC03-01/02; 03/04): MS11 routes only to an ordering clinician on the office's physician roster (a real
       list) who is not the patient, requester, proxy or on the conflict list; null, empty, outside or patient-side orderers go to the
       clinician on duty (MS31, widened to exactly those cases). MS30 still refuses to close while the result is unrouted.
 Null recipient (A3-MS-AC03-11): MS21 needs a non-empty text insurer on file; sweep: MR05 needs a non-empty text attending clinician.
 Signing physician (A3-MS-AC02-07/08/09, A3-MS-AC08-01/02): MS12/MS13/MS26 name the signer ($signedBy): the attestation must be by that
       person, who is on the physician roster and not on the patient's side; MS12/MS13 signatures are also bound to record.revision
       (one signature files one entry).
 Identity first (A3-MS-AC09-01/02/03): MS12, MS13, MS21 and MS26 need contact.identityVerified.
 Protective patient acts (A3-MS-AC07-05..09, A3-MR-AC07-05..08): MS16/MR16, MS29/MR29, MS09 carry no conflict-list check. MS15/MR15
       and MR24 (signing, statement of disagreement) keep theirs: round-3 controls A3-MS-AC11-21 / A3-MR-AC11-18 hold on it (KL-MS-7, KL-MR-6).
 Two-person office (A3-MS-AC06-13, A3-MR-AC06-09): MS19/MR19 may be done by a present rostered colleague once the owner is recorded
       absent (as MS20/MS30 already were). NOT changed: closing with an approved release unsent stays refused (A3-MS-AC06-14, A3-MR-AC06-10).
 No privacy officer in the set-up (A3-MS-AC06-15, A3-MR-AC06-11): MS32/MR31 open to any privacy officer when neither officer is named.
 Privacy officer's relative (A3-MS-AC10-07, A3-MR-AC10-05): MS01/MR01 no longer refuse; that officer cannot decide (NOT_SUBJ) and the
       deputy decides at once (decider()).
 Digit-leading ids (A3-MS-AC11-06/07/08, A3-MR-AC11-05/06): ids are typed as non-empty text (>""), lists as lists whose first id is text
       (>=[""]), no longer "from A on".
 MR only: an amendment reference already in the record is refused (A3-MR-AC09-09, MR21 and MR22); the retrieving specialist can never be
       the clinician served (A3-MR-AC02-12, minor under KL-MR-2).

--- r3 header ---
CL-ONET-20261209-D115-r3: repair of D115-r2 after attack round 2 (AUDIT-A2-D115-r2, NOT_FIT, 16 findings; sha256 3a05d434...),
the last attack round (LC-D19): each defect CLASS is swept across every op of both records, not only the reported op.
This file is authoring/batch_d115r2.py (committed f53b4e02a) with the r3 edits; every A2 finding has a scenario named after its
control (prefix A2-, block "r3: AUDIT-A2-D115-r2" near the end), plus sweep scenarios (prefix R3-).
 Result routing liveness (A2-MS-R2-01/02/03/07): MS11 routes a result to its ordering clinician in EVERY status (NEW, OPEN, CLOSED,
       withdrawn) as a declared postCloseDuty; new MS31 routes a result with no ordering clinician on the office's physician roster
       (none named, malformed, or not an office physician) to the clinician on duty, also in every status. MS01 no longer requires
       result.routed absent (routing before the contact opens is allowed); it only types it (boolean).
       Sweep of the same class (an op allowed before open writes a field MS01 required absent): MS09 opt-out in NEW no longer blocks
       MS01 (contact.optedOut typed boolean instead of carried-in).
 Revocations (A2-MS-R2-24/25/26/28, A2-MR-R2-12/13/14/16): MS16/MR16 are repeatable, have no status precondition (before open, open,
       after close) and write only set values (consent.status, consent.revokedBy): the patient.revocations counter is gone, so no
       data shape of a counter can refuse a revocation (typing it at open could not protect a revocation made before open).
       Conflict-list guards treat an absent (or null) patient.conflictedStaff as empty on EVERY op (staff and patient acts; MS01 no
       longer refuses to open a contact for a patient with no conflict list). On protective patient acts (MS16, MR16, MS29, MR29,
       MS09: revoke, withdraw, opt out) a conflict list that is not a list is ignored, so it can never refuse them.
 Set-up typing (A2-MS-R2-10, A2-MR-R2-01/02): every list used with in/nin or appended to is typed at MS01/MR01: rosters
       (office.secretaries, office.specialists) are non-empty lists; office.recipientRegistry, office.physicians,
       patient.conflictedStaff, record.careTeam, record.entryRefs, record.amendments, record.amendedEntries, record.declinedRecipients,
       record.documents, record.indexed, record.clinicalEntries, record.amendDeclinedEntries, record.disagreements are absent or lists
       whose first id is text ('p>=["A"]'), so "in" is list membership (exact id equality), never a substring match; record.revision
       is absent or a real number; contact/case handovers and case.forms are carried-in workflow state (absent at open).
       Sweep of the same class (bookkeeping that a seeded value can refuse): MS04 (symptoms to the clinician) and MR13 (privacy
       incident) write only set values, so a malformed seeded counter or log can never refuse them, before or after open.
 MS08 (A2-MS-R2-40): the order's signer is a rostered physician who is not the requester, proxy, patient or on the conflict list.
       Sweep: the attending clinician who signs an addendum (MR06) or agrees an amendment (MR22) is not the requester, proxy, patient
       or conflicted.
 KL-MR-2 waiver kept exactly as declared (care team trusted; record.careTeam now typed so membership is exact).

--- r2 header ---
CL-ONET-20261209-D115-r2: repair of D115-r1 after attack round 1 (AUDIT-A1-D115-r1, NOT_FIT, 14 findings; sha256 71c6546a...).
This file is authoring/batch_d115.py (committed c49af1c94) with the r2 edits; every finding has a scenario named after its control
(prefix A1-, block "r2: AUDIT-A1-D115-r1" near the end):
 AC06-10 MS30 refuses to close while a result for the patient is unrouted; MS11 routing open in every status but CLOSED.
 AC07-06/08 a REVOKED authorisation carried from an earlier contact/case no longer blocks MS15/MR15: the patient (or verified
       proxy) may sign a fresh authorisation; the revocation is counted on patient.revocations and blocks only the old one.
 AC02-01/02/03 (MS, MR) the conflict checks (patient, requester, proxy, patient.conflictedStaff) on MS27/MS28/MS30, MR27/MR28/MR30,
       MR25, MS06, MR05, MR09: every op that acts on the case.
 AC08-04 MS08: order.signedBy must be in office.physicians.
 AC08-05 MS10: the intake form is signed by contact.requesterId: the patient, or the verified representative who asked.
 AC11-02/04 recipients are ids from office.recipientRegistry (MS14/MR14), so decline memory compares registry ids, not free text.
 AC07-10 MR12 (named-clinician access) refuses a clinician whose release was declined (record.declinedRecipients, release DECLINED).
 AC07-08 probe: MS16/MR16 also accepted when the authorisation on file is already REVOKED (a repeated revocation is recorded, never refused).
 AC11-06 MR21 amends only clinical-system entry ids (record.clinicalEntries, written by no op); the denial is keyed on that id.

--- r1 header ---
CL-ONET-20261209-D115-r1: 43-6013.00 Medical Secretaries and Administrative Assistants and 29-2072.00 Medical Records
Specialists. LC-D26 split of the retired CL-ONET-20261209-D101-r7 (Antigravity HOLD MSG-Antigravity-20261209T052441Z-006),
LC-D31c core first version (at most 40 ops per record, every O*NET 31.0 task covered, safety / privacy / consent rules
included). Engine kwm-engine-v2.15, single writer LC-D20 (lock D115). Written from scratch: no op of D101 is reused.

Antigravity findings on D101-r7 fixed by design (split plan /home/claude/out/lcd26/split-plan.json):
 43-6013.00 D11_SELF_DEALING  (OP09 requester approves and transfers a release to herself): release is approved by the
            privacy officer (never the patient, requester, proxy or a staff member on the patient's conflict list) and
            sent by the case owner, who is never any of those people nor the approver; a conflicted secretary can neither
            open the contact nor be handed it.
 43-6013.00 D11_NO_EMERGENCY_OP: MS05, a 990 call by any secretary in every status but CLOSED, repeatable, logged,
            gated by nothing else (no roster, assignment, attestation, approval or timer).
 43-6013.00 AG-D101R7:OP02 (symptom escalation dead in RECORDS): MS04 escalates to the clinician on duty in every status
            but CLOSED, any secretary, repeatable.
 29-2072.00 AG-D101R7:OP08 (internal access on a REVOKED or expired authorisation): MR19 needs a care-team relationship or
            an authorisation that is ACTIVE, not past its end time, names that clinician and covers the scope.
 29-2072.00 D11_SELF_DEALING OP07 (verify requester authority): MR11 refuses the proxy, patient, requester and conflicted
            staff as checker.

The ten design rules of the request and where each is met are listed in RULES at the bottom of this file and in the
report. usage: python3 authoring/batch_d115r4.py /tmp/onet31/db_31_0_csv /home/claude/out/d115r4/CL-ONET-20261209-D115-r4.json"""
import copy, hashlib, json, os, re, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import kwm_build
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261209-D115-r9"


def E(op, params=None, att=None, msg=None, by=None, at=None, approval=None):
    e = P._trim((op, params, att, msg, by, at))
    if approval:
        e = tuple(list(P._pad(e)) + [{"approval": approval}])
    return e


def find(events, op, nth=0):
    return [i for i, e in enumerate(events) if e[0] == op][nth]


def nested(base, kw):
    out = copy.deepcopy(base)
    for k, v in kw.items():
        P._set(out, k.replace("__", "."), v)
    return out


# r3 typing and conflict helpers (A2 round). The engine compares lists lexicographically and refuses (False) a comparison
# between a list and a text, so 'p>=["A"]' holds only for a non-empty list whose first id is text from "A" on; with it "in"/"nin"
# on p is exact list membership, never a substring match. Elements past the first are compared by exact equality with typed
# non-empty text actors and params, so a non-text element can never match anyone.
def VIS(p):  # r5: a value whose first character is an ASCII letter or digit (blank, padded-left, invisible-first and non-text fail)
    return f'{p}>="0" AND {p}<":" OR {p}>="A" AND {p}<"[" OR {p}>="a" AND {p}<"{{"'


def VISLIST(p):  # r5: a list whose first entry is such a value (the engine compares lists by their first differing entry)
    return f'{p}>=["0"] AND {p}<[":"] OR {p}>=["A"] AND {p}<["["] OR {p}>=["a"] AND {p}<["{{"]'


def IDLIST(p):  # r4: [""] (any text first id); r5: the first id starts with a letter or digit
    return f'{p}! OR {p}=[] OR ' + VISLIST(p)


def NEIDLIST(p):
    return VISLIST(p)


def NUM0(p):  # absent or a real non-negative number (true/false and text fail: p+0 resolves only for int/float)
    return f"{p}! OR {p}>=0 AND {p}>=@{p}+0"


def DECL_OK(who):  # r6 (OPUS5-MS-LEG-01/02): a recipient the privacy officer declined for this record is reached by no channel
    return f"record.declinedRecipients! OR {who} nin @record.declinedRecipients"


def PAPER_OK(who):  # r7 (LC-D45b): a recipient declined for a paperwork reason is blocked until a valid authorisation is recorded (lift)
    return f"record.paperworkDeclines! OR {who} nin @record.paperworkDeclines OR {who} in @record.paperworkLifts"


def CONF(who="$actor"):  # an absent (or null) conflict list is an empty one
    return f"patient.conflictedStaff! OR {who} nin @patient.conflictedStaff"


# r4: protective patient acts (revoke, withdraw, opt out) carry NO conflict-list check at all: the actor is already tied to the
# patient or the verified proxy who asked, the act only ever blocks or ends something, and no shape or content of the conflict list
# (a number, true, text, or the patient's own id on it) may refuse it (A3-*-AC07-05..09).
TEXT = VIS  # r4: a non-empty text id; r5 (LC-D36 round 1): it must start with an ASCII letter or digit, so " ", U+200B and padded-left values fail


# =====================================================================================================================
# Shared privacy and case-control block (both records): identity, proxy authority, release request, authorisation,
# revocation, privacy-officer decision with a deputy fallback, release, release closed with a notice, owner absence,
# reassignment, withdrawal, closure with a notice.
# =====================================================================================================================
def decider(C, t):
    """r4 (A3-*-AC10): the deputy decides after the window, or at once when the privacy officer may not decide this case at all
    (the officer is on the patient's conflict list, or is the patient, the requester or the proxy)."""
    dep = "$actor=@office.deputyPrivacyOfficer"
    return (f"$actor=@office.privacyOfficer OR {dep} AND $now>=@{t}+@office.decisionWindowMinutes"
            f" OR {dep} AND office.privacyOfficer in @patient.conflictedStaff OR {dep} AND office.privacyOfficer=@{C}.patientId"
            f" OR {dep} AND office.privacyOfficer=@{C}.requesterId OR {dep} AND office.privacyOfficer=@{C}.proxyId")


def shared(C, px, staff, roster, T, obj, pd):
    """C case root, px op prefix, staff role, roster path, T {key: [taskIds]}, obj wording {key: text}, pd the paperwork-decline op id (r7)."""
    OPEN, LIVE = f"{C}.status=OPEN", f"{C}.status!=CLOSED"
    LIVE_ANY = f"{C}.status! OR {C}.status!=CLOSED"  # r3: a must-go-through act also holds when the status is absent or null
    NOT_SUBJ = [f"$actor!=@{C}.patientId", f"$actor!=@{C}.requesterId", f"$actor!=@{C}.proxyId", CONF()]
    OWNER = [f"$actor=@{C}.assignedTo", f"$actor nin @{C}.absentStaff"]
    CLOSE_WHO = [f"$actor=@{C}.assignedTo OR {C}.assignedTo in @{C}.absentStaff", f"$actor nin @{C}.absentStaff", f"$actor in @{roster}"]
    SIDE = f"$actor=@{C}.patientId AND $actor=@patient.id OR $actor=@{C}.requesterId AND $actor=@{C}.proxyId AND {C}.proxyVerified=true"
    REQ_OK = f"{C}.requesterId=@{C}.patientId OR {C}.proxyVerified=true"
    PB = f"patient.id=@{C}.patientId"
    RB = f"record.patientId=@{C}.patientId"
    CONSENT_OK = ["consent.status=ACTIVE", f"consent.patientId=@{C}.patientId", "consent.recipient=@release.recipient",
                  "consent.scope=@release.scope", "$now<=@consent.expiresAt", f"consent.signedBy=@{C}.patientId OR consent.signedBy=@{C}.proxyId"]
    DECIDER = lambda t: decider(C, t)
    MEM = "record.declinedRecipients! OR release.recipient nin @record.declinedRecipients"
    PMEM = PAPER_OK("release.recipient")  # r7 (LC-D45b)
    SCOPES = "enum SUMMARY|LABS|IMAGING|VISIT_NOTES|FULL"
    ops = [
     (f"{px}02", T["verify"], staff, "verify",
      "identity of the patient concerned checked against two identifiers on the patient's record (date of birth and record number) before anything is booked, filed or released",
      [OPEN], [f"{C}.identityVerified:=true"],
      "case owner only; never the patient, the requester, the named proxy or a staff member on the patient's conflict list; both identifiers must match", "identity check note", "MSMM", None),
     (f"{px}03", T["proxy"], staff, "verify",
      "proxy (personal representative) authority checked from the document that names them (power of attorney, guardianship order or the patient's signed designation) before the proxy may sign or ask for anything",
      [OPEN], [f"{C}.proxyVerified:=true", f"{C}.proxyDocument:=$docType"],
      "case owner only; never the proxy themselves (or the patient, requester or conflicted staff); only when a proxy is named on the case; the patient's identity first",
      "authority check note", "MSMM", None),
     (f"{px}14", T["release"], staff, "capture",
      "records release request logged: who asks (the patient or the verified personal representative), the recipient and the scope",
      [OPEN], ["release.status:=REQUESTED", "release.recipient:=$recipient", "release.scope:=$scope", "release.requestedAt:=$now", "release.loggedBy:=$actor"],
      "case owner, never the patient, requester, proxy or conflicted staff; identity verified; a recipient the patient's record shows as declined on the merits before is refused (no resubmission to another decider); r7 (LC-D45b): a recipient declined only for a paperwork reason may be asked for again, with a fresh authorisation",
      "release request", "MSMM", None),
     (f"{px}15", T["release"], "patient or personal representative", "consent",
      "release authorisation signed by the patient (or the verified personal representative who asked) naming this recipient, this scope and an end time",
      [OPEN, "release.status=REQUESTED"],
      ["consent.status:=ACTIVE", f"consent.patientId:=@{C}.patientId", "consent.recipient:=$recipient", "consent.scope:=$scope", "consent.expiresAt:=$expiresAt", "consent.signedBy:=$actor", "consent.revokedBy:=~"],
      "the patient, or the requester when the requester is the named and verified proxy; recipient and scope equal the logged request; end time after now and within a year",
      "signed authorisation", "MMMM", None),
     (f"{px}16", T["release"], "patient or personal representative", "revoke",
      "release authorisation revoked by the patient or the verified personal representative; allowed at any time and as often as asked (every revocation of any authorisation, a fresh one after an earlier revocation included), before the case is opened and after it is closed; a revocation is always recorded and only ever blocks a release",
      [], ["consent.status:=REVOKED", "consent.revokedBy:=$actor"],
      "the patient, or the verified proxy who asked; nothing else (no status, timer, counter or approval)", "revocation record", "MMMM", None),
     (f"{px}17", T["release"], "privacy officer", "approve",
      "records release approved: authorisation in force (not revoked, not past its end time), signed for this patient, naming this recipient and covering this scope; identity and any representative's authority verified; r7 (LC-D45b): the approval records that a valid authorisation for this recipient is on file, which lifts an earlier paperwork decline of this recipient (record.paperworkLifts)",
      [OPEN, "release.status=REQUESTED"], ["release.status:=APPROVED", "release.approvedBy:=$actor", "record.paperworkLifts<<@release.recipient"],
      "the privacy officer, or the deputy once the office's decision window has passed with no decision; never the patient, requester, proxy or conflicted staff",
      "release decision", "SSMM", None),
     (f"{px}18", T["release"], "privacy officer", "reject",
      "records release declined on its merits (r7: not covered, or not the minimum necessary; a paperwork reason is " + pd + "); the declined recipient is remembered on the patient's record across " + obj['case'] + "s, and no outgoing channel of the record reaches that recipient again, permanently (r6; r7 LC-D45b: nothing in KEY lifts a merits decline): " + obj['channels'] + ", so the decision cannot be asked again or taken to another decider",
      [OPEN, "release.status=REQUESTED"], ["release.status:=DECLINED", "release.declineReason:=$reason", "release.declinedBy:=$actor", "record.declinedRecipients<<@release.recipient"],
      "the privacy officer, or the deputy after the decision window; never the patient, requester, proxy or conflicted staff", "release decision", "SSMM", None),
     (pd, T["release"], "privacy officer", "reject",
      "records release declined for a paperwork reason (r7, LC-D45b): no valid authorisation, or none signed; the recipient is remembered on the patient's record as declined for paperwork (record.paperworkDeclines) and is blocked on the same channels as a merits decline (" + obj['channels'] + ") until a valid authorisation for that recipient is recorded, that is until the privacy officer approves a release to that recipient on an authorisation in force (" + px + "17, record.paperworkLifts); a new release request for that recipient is allowed; the decline clears every earlier lift (record.paperworkLifts), so no lift outlives a newer paperwork decline",
      [OPEN, "release.status=REQUESTED"], ["release.status:=DECLINED", "release.declineReason:=$reason", "release.declinedBy:=$actor", "record.paperworkDeclines<<@release.recipient", "record.paperworkLifts:=[]"],
      "the privacy officer, or the deputy after the decision window; never the patient, requester, proxy or conflicted staff; only a paperwork reason (a merits decline is " + px + "18); r8: NO_AUTHORISATION (none signed) only while no authorisation in force for this recipient and scope is on file (one on file that the officer judges invalid is NO_VALID_AUTHORISATION)", "release decision", "SSMM", None),
     (f"{px}19", T["send"], staff, "transfer",
      "approved records sent to the named recipient by a secure channel, only the approved scope (minimum necessary); every release logged; never to a recipient declined on the merits, nor to one declined for paperwork whose decline no approval has lifted (r7)",
      [OPEN, "release.status=APPROVED"], ["release.status:=SENT", "release.sentTo:=$recipient", "release.sentScope:=$scope", "release.log<<$recipient"],
      "case owner, or any present colleague on the roster once the owner is recorded absent; never the approver, patient, requester, proxy or conflicted staff; recipient and scope equal the approval and the authorisation; authorisation still in force at the moment of sending",
      "release log", "SSMM", None),
     (f"{px}20", T["release"], staff, "notify",
      "release closed without sending, with a notice to the requester giving the reason: authorisation revoked, past its end time, never signed within the decision window, or no decision within the window",
      [OPEN, "release.status in REQUESTED|APPROVED"], ["release.status:=REFUSED", "release.refusalReason:=$reason"],
      "case owner, or any present colleague on the roster once the owner is recorded absent; each reason only when it is true", "notice to requester", "SSMM", None),
     (f"{px}27", T["case"], staff, "notify",
      f"the {obj['case']}'s owner reported absent to the {obj['boss']}, so a colleague can take it over; the reporter is recorded and may not take it",
      [OPEN], [f"{C}.absentStaff<<@{C}.assignedTo", f"{C}.absenceReporters<<$actor"],
      "any present colleague on the roster other than the owner; once per owner", "absence report", "MSMM", None),
     (f"{px}28", T["case"], staff, "assign",
      f"{obj['case']} handed over to another colleague on the roster who is present, not conflicted and did not report the owner absent; by the owner, or by a present colleague once the owner is recorded absent",
      [OPEN], [f"{C}.assignedTo:=$to", f"{C}.handovers<<$to"],
      "never to someone recorded absent, to a conflicted person, to the patient, requester or proxy, or to a colleague who reported the owner absent",
      "handover log", "MSMM", None),
     (f"{px}29", T["case"], "patient or personal representative", "revoke",
      f"request withdrawn by the requester themselves (or the patient); allowed at any time while the {obj['case']} is not closed; the {obj['case']} closes",
      [LIVE_ANY], [f"{C}.status:=CLOSED", f"{C}.outcome:=WITHDRAWN", f"{C}.withdrawnById:=$actor"],
      "the requester or the patient only", "withdrawal note", "MMMM", None),
     (f"{px}30", T["close"], staff, "notify",
      f"{obj['case']} closed with an outcome notice to the requester once nothing is pending (no release or amendment awaiting a decision or sending)",
      [OPEN], [f"{C}.status:=CLOSED", f"{C}.outcome:=COMPLETED", f"{C}.closedBy:=$actor"],
      "case owner, or any present colleague on the roster once the owner is recorded absent" + obj.get("close_note", ""), "outcome notice", "SSMM", None),
    ]
    guards = {
     f"{px}02": OWNER + NOT_SUBJ + ["$dob=@patient.dob", "$mrn=@patient.mrn", PB],
     f"{px}03": OWNER + NOT_SUBJ + [f"{C}.proxyId!=NONE", f"{C}.identityVerified=true", PB],
     f"{px}14": OWNER + NOT_SUBJ + [f"{C}.identityVerified=true", REQ_OK, "$recipient in @office.recipientRegistry", "record.declinedRecipients! OR $recipient nin @record.declinedRecipients", PB, RB],
     f"{px}15": [SIDE, CONF(), "consent.status! OR consent.status=REVOKED",
                 f"consent.patientId! OR $actor=@consent.patientId OR $actor=@{C}.proxyId AND consent.patientId=@{C}.patientId", f"{C}.identityVerified=true", "$recipient=@release.recipient", "$scope=@release.scope",
                 "$expiresAt>$now", "$expiresAt<=$now+525600", PB],
     f"{px}16": [f"$actor=@consent.patientId OR {SIDE}", PB, "consent.status! OR consent.status?"],
     f"{px}17": [DECIDER("release.requestedAt")] + NOT_SUBJ + CONSENT_OK + [f"{C}.identityVerified=true", REQ_OK, MEM, PB, RB],
     f"{px}18": [DECIDER("release.requestedAt")] + NOT_SUBJ + [PB],
     # r8 (OPUS7-*-PW-01, minor): NO_AUTHORISATION ("none signed") is refused while an authorisation in force for this recipient and scope is
     # on file; whether that authorisation is valid stays the officer's judgement (NO_VALID_AUTHORISATION, KL-*-LAW-1)
     pd: [DECIDER("release.requestedAt")] + NOT_SUBJ + [PB, "$reason!=NO_AUTHORISATION OR consent.status! OR consent.status!=ACTIVE"
                                                         " OR consent.recipient!=@release.recipient OR consent.scope!=@release.scope OR $now>@consent.expiresAt"],
     f"{px}19": CLOSE_WHO + NOT_SUBJ + ["$actor!=@release.approvedBy", "$recipient=@release.recipient", "$scope=@release.scope", MEM, PMEM] + CONSENT_OK
                + [f"{C}.identityVerified=true", PB, RB],
     f"{px}20": CLOSE_WHO + NOT_SUBJ + [
         "$reason!=AUTHORISATION_REVOKED OR consent.status=REVOKED",
         "$reason!=AUTHORISATION_EXPIRED OR consent.status=ACTIVE AND $now>@consent.expiresAt",
         "$reason!=NO_AUTHORISATION OR consent.status! AND $now>=@release.requestedAt+@office.decisionWindowMinutes",
         "$reason!=NOT_DECIDED_IN_TIME OR release.status=REQUESTED AND $now>=@release.requestedAt+@office.decisionWindowMinutes", PB],
     f"{px}27": NOT_SUBJ + [f"$actor in @{roster}", f"$actor!=@{C}.assignedTo", f"$actor nin @{C}.absentStaff", f"{C}.assignedTo nin @{C}.absentStaff"],
     f"{px}28": NOT_SUBJ + [f"$actor=@{C}.assignedTo OR {C}.assignedTo in @{C}.absentStaff", f"$actor nin @{C}.absentStaff", f"$actor in @{roster}",
                 f"$to in @{roster}", f"$to!=@{C}.assignedTo", f"$to nin @{C}.absentStaff", f"$to nin @{C}.absenceReporters",
                 f"$to!=@{C}.patientId", f"$to!=@{C}.requesterId", f"$to!=@{C}.proxyId", CONF("$to")],
     f"{px}29": [f"$actor=@{C}.requesterId OR $actor=@{C}.patientId AND $actor=@patient.id"],
     f"{px}30": CLOSE_WHO + NOT_SUBJ + ["release.status! OR release.status in SENT|DECLINED|REFUSED", PB] + obj.get("close_extra", []),
    }
    params = {
     f"{px}02": {"dob": "text", "mrn": "text"},
     f"{px}03": {"docType": "enum POWER_OF_ATTORNEY|GUARDIANSHIP_ORDER|SIGNED_DESIGNATION"},
     f"{px}14": {"recipient": "text", "scope": SCOPES},
     f"{px}15": {"recipient": "text", "scope": SCOPES, "expiresAt": "num 0..100000000"},
     f"{px}18": {"reason": "enum NOT_COVERED|NOT_MINIMUM_NECESSARY"},  # r7 (LC-D45b): merits reasons only
     pd: {"reason": "enum NO_VALID_AUTHORISATION|NO_AUTHORISATION"},  # r7: paperwork reasons, lifted by a later approval
     f"{px}19": {"recipient": "text", "scope": SCOPES, "channel": "enum SECURE_EMAIL|SECURE_FAX|REGISTERED_MAIL"},
     f"{px}20": {"reason": "enum AUTHORISATION_REVOKED|AUTHORISATION_EXPIRED|NO_AUTHORISATION|NOT_DECIDED_IN_TIME"},
     f"{px}28": {"to": "id"},
    }
    recipients = {f"{px}20": f"@{C}.requesterId", f"{px}27": [obj["boss"]], f"{px}30": f"@{C}.requesterId"}
    branch = {f"{px}19": "5:release", f"{px}18": "5:decline", pd: "5:decline", f"{px}20": "5:refuse with notice", f"{px}29": "7:withdrawn", f"{px}30": "7:completed"}
    return ops, guards, params, recipients, branch, dict(OPEN=OPEN, LIVE=LIVE, LIVE_ANY=LIVE_ANY, NOT_SUBJ=NOT_SUBJ, OWNER=OWNER, PB=PB, RB=RB, SIDE=SIDE)


# r8 (LC-D48, OPUS7 H1): the record's revision is required at set-up (a real non-negative number), so no signature's revision binding
# is ever empty; the contact/case carries its own reference from the contact or case log ({C}.ref), new to the patient's record
# (record.contactRefs / record.caseRefs, carried across contacts/cases, appended at open), so every signature is bound to this case.
REV_REQ = "record.revision>=0 AND record.revision>=@record.revision+0 AND record.revision<=1000000000"  # r9 (OPUS8-*-REV/SIG): bounded, so +1 is exact


def open_guards(C, roster, carried, refs):
    """Set-up at case open: typed and bounded values, the people on the case, and no workflow state carried in."""
    return [f"$actor in @{roster}", f"patient.id=@{C}.patientId", f"record.patientId=@{C}.patientId",
            f"{C}.requesterId=@{C}.patientId OR {C}.requesterId=@{C}.proxyId", f"{C}.proxyId?", f"{C}.proxyId!=@{C}.patientId",
            f"$actor!=@{C}.patientId", f"$actor!=@{C}.requesterId", f"$actor!=@{C}.proxyId", CONF(),
            NEIDLIST(roster), IDLIST("patient.conflictedStaff"), IDLIST("office.recipientRegistry"), IDLIST("record.declinedRecipients"),
            IDLIST("record.paperworkDeclines"), IDLIST("record.paperworkLifts"), IDLIST("record.amendments"), REV_REQ, "consent! OR consent.status?",
            TEXT(f"{C}.ref"), IDLIST(refs), f"{refs}! OR {C}.ref nin @{refs}",
            "office.decisionWindowMinutes>=5", "office.decisionWindowMinutes<=10080",
            "office.privacyOfficer?", "office.deputyPrivacyOfficer?", "office.privacyOfficer!=@office.deputyPrivacyOfficer",
            f"office.privacyOfficer nin @{roster}", f"office.deputyPrivacyOfficer nin @{roster}",
            f"{C}.identityVerified!", f"{C}.proxyVerified!", f"{C}.assignedTo!", f"{C}.absentStaff!", f"{C}.absenceReporters!",
            "consent.status! OR consent.status=REVOKED", "consent.status=REVOKED OR consent.recipient!"] + [f"{r}!" for r in carried] \
           + [TEXT(p) for p in (f"{C}.patientId", f"{C}.requesterId", f"{C}.proxyId", "office.privacyOfficer", "office.deputyPrivacyOfficer")]


OPEN_POSTS = lambda C: [f"{C}.status:=OPEN", f"{C}.assignedTo:=$actor", f"{C}.openedBy:=$actor", f"{C}.absentStaff:=[]", f"{C}.absenceReporters:=[]"]

LAW_KLS = lambda px, rec: [
 {"id": f"KL-{px}-LAW-1", "severity": "minor", "boundary": "LAW", "description": (
  "What makes a release authorisation valid (form, required statements, signature, end date), when health information may be disclosed without "
  "one (treatment, payment, operations, disclosures required by law, public health, court orders) and how fast a request must be answered are "
  "set by HIPAA-like privacy rules and, in Trinidad and Tobago, by the Data Protection Act 2011 (only partly in force) and professional rules. "
  f"KEY checks the authorisation's presence, status, end time, patient, recipient and scope; it does not judge its legal sufficiency ({rec}).")},
 {"id": f"KL-{px}-LAW-2", "severity": "minor", "boundary": "LAW", "description": (
  "Who may act as a patient's personal representative (power of attorney, guardianship, parent of a minor, executor) and what documents prove it "
  f"are matters of law. KEY records the document type and refuses the proxy as their own checker; the legal adequacy of the document is the "
  f"checker's judgement under local law ({px}03).")},
 {"id": f"KL-{px}-LAW-3", "severity": "minor", "boundary": "LAW", "description": (
  "The minimum-necessary standard and any patient right to request restrictions are legal rules applied by human judgement. KEY enforces only "
  f"that what is sent equals the scope the patient authorised and the privacy officer approved ({px}17, {px}19); it cannot judge that a "
  "narrower scope would have served the purpose.")},
]


# =====================================================================================================================
# 43-6013.00 Medical Secretaries and Administrative Assistants
# =====================================================================================================================
C = "contact"
MS_T = {"verify": ["780", "777"], "proxy": ["780", "781"], "release": ["783", "781"], "send": ["783"], "case": ["777"], "close": ["777", "779"]}
ms_ops, ms_g, ms_p, ms_r, ms_b, H = shared(C, "MS", "medical secretary", "office.secretaries", MS_T,
                                           {"case": "contact", "boss": "practice manager",
                                            "channels": "no further release request or release (MS14, MS19), no letter (MS25, MS26), no insurance claim (MS21) and no result routing (MS11)",
                                            "close_extra": ["result.routed=true OR result.patientId! OR result.patientId!=@contact.patientId"]}, "MS33")
OPEN, LIVE, NOT_SUBJ, OWNER, PB, RB = H["OPEN"], H["LIVE"], H["NOT_SUBJ"], H["OWNER"], H["PB"], H["RB"]
LIVE_ANY = H["LIVE_ANY"]
SIDE = H["SIDE"]
# r4 (A3-MS-AC03-01..04): the ordering clinician a result is routed to is never on the patient's side
ORDERER_OK = ["result.orderingClinician!=@contact.patientId", "result.orderingClinician!=@contact.requesterId", "result.orderingClinician!=@contact.proxyId",
              CONF("result.orderingClinician")]
# r4 (A3-MS-AC02-07/08/09, AC08-01): the physician who signs is named on the event ($signedBy), is the signer of the attestation,
# is on the office's physician roster and is not on the patient's side
SIGNER_OK = ["office.physicians>=[]", "$signedBy in @office.physicians", "$signedBy!=@contact.patientId", "$signedBy!=@contact.requesterId",
             "$signedBy!=@contact.proxyId", CONF("$signedBy")]
IDV = "contact.identityVerified=true"  # r4 (A3-MS-AC09-01/02/03)
# r6 (OPUS5-MS-SEED-01): the visit a claim or bill names is the arrival MS10 recorded in this contact, or the attended visit of this
# patient in the practice-management system (declared external authority), matched by its id
VISIT_OK = ("$visit=@appt.visitId AND appt.status=ARRIVED AND appt.patientId=@contact.patientId"
            " OR $visit=@visit.id AND visit.status=ATTENDED AND visit.patientId=@contact.patientId")
MS_CARRIED = ["release", "appt", "intake", "bill", "claim", "doc", "supply", "order.testBooked", "contact.handovers", "contact.letters", "contact.lettersSent"]
# r7 (LC-D45a, SON6-MS-19/20): the patient's bill is net of any claim on the visit. B_CLAIMED: claimed in this contact (the insurer's share
# as claimed is deducted); B_DECIDED: the practice-management system shows the claim decided (what the insurer paid is deducted). Any other
# bill is the full fee for a visit never claimed (the three NEVER_CLAIMED guards below, each read as "B_CLAIMED or B_DECIDED or ...").
B_CLAIMED = "$visit=@claim.visit AND claim.status=SUBMITTED AND $due=@office.visitFee-@claim.amount"
B_DECIDED = ("$visit=@visit.id AND visit.claimStatus in PAID|PARTIALLY_PAID|DENIED AND visit.insurerPaid>=0 AND visit.insurerPaid<=@office.visitFee"
             " AND $due=@office.visitFee-@visit.insurerPaid")  # r8 (OPUS7-MS-BILL-01): a negative (or above-fee) insurer payment is no decided share
NET_DUE = [f"{B_CLAIMED} OR {B_DECIDED} OR record.claimedVisits! OR $visit nin @record.claimedVisits",
           f"{B_CLAIMED} OR {B_DECIDED} OR visit.id! OR $visit!=@visit.id OR visit.claimStatus!",
           f"{B_CLAIMED} OR {B_DECIDED} OR claim.visit! OR claim.visit!=$visit",
           f"{B_CLAIMED} OR {B_DECIDED} OR $due=@office.visitFee"]
ms_ops = [
 ("MS01", ["777", "779"], "medical secretary", "capture",
  "contact opened for a caller or visitor: the patient concerned, who asks (the patient or the named personal representative) and what is needed",
  ["contact.status=NEW"], OPEN_POSTS(C) + ["contact.purpose:=$purpose", "supply.spent:=0", "record.contactRefs<<@contact.ref"],
  "a secretary on the roster who is not the patient, requester, proxy or on the patient's conflict list; set-up typed and bounded; no workflow state carried in; r8: the contact log's reference (contact.ref) is new to the patient's record (record.contactRefs, appended) and the record's revision is set (a number from 0; r9: at most 1,000,000,000, so every +1 is exact)",
  "contact log", "MSMM", None),
 ("MS04", ["777", "778"], "medical secretary", "escalate",
  "caller's or visitor's symptoms passed at once to the clinician on duty (the secretary never triages); any secretary, at any time while the contact is not closed, as often as needed; the contact keeps only that the clinician was alerted (who escalated, when known, is on the event in the log), so no seeded counter or log and no missing name can refuse it",
  [LIVE_ANY], ["contact.clinicianAlerted:=true"],
  "any secretary; nothing else is checked (no roster, assignment, identity or approval)", "escalation log", "MSME", None),
 ("MS05", ["777", "779"], "medical secretary", "notify",
  "emergency services (990) called for a caller or visitor in danger (collapse, chest pain, breathing difficulty); any secretary, at any time while the contact is not closed, every call counted and timed (the caller, when known, is on the event in the log: a call with no named caller still goes through)",
  [LIVE], ["contact.emergencyCalls+=1", "contact.emergencyCallLog.times<<$now"],
  "any secretary; nothing else is checked (no roster, assignment, identity, approval or timer)", "emergency call log", "MSME", None),
 ("MS06", ["775"], "medical secretary", "schedule", "appointment, diagnostic visit or consultation booked for the verified patient",
  [OPEN], ["appt.status:=BOOKED", "appt.slot:=$slot", "appt.patientId:=@contact.patientId"],
  "case owner; identity verified", "booking", "SSMM", None),
 ("MS07", ["775"], "KEY", "notify", "appointment confirmation and reminder sent to the patient (never after the patient opted out)",
  [OPEN, "appt.status=BOOKED"], ["appt.confirmed:=true"], "only to the patient of this contact; not after an opt-out", "message log", "XXXX", None),
 ("MS08", ["20438"], "medical secretary", "schedule", "laboratory test or imaging booked for the verified patient from the physician's signed order",
  [OPEN], ["order.testBooked:=true", "order.testSlot:=$slot"], "case owner; identity verified; the order is for this patient and signed by a physician on the office's roster who is not the patient, the requester, the proxy or on the patient's conflict list; the secretary names that signer from the order as a canonical id (r5), so a blank, padded or invisible signer on the order can never book a test",
  "booking", "SSMM", None),
 ("MS09", ["775"], "patient or personal representative", "revoke",
  "appointment reminders and other non-essential messages stopped (opt-out); allowed at any time while the contact is not closed",
  [LIVE_ANY], ["contact.optedOut:=true", "contact.optedOutBy:=$actor"], "the patient, or the verified proxy who asked", "preference record", "MMMM", None),
 ("MS10", ["780", "779"], "medical secretary", "capture",
  "arrival recorded and intake interview completed (history, insurance, consents); the patient signs the intake form; the visit is recorded under its visit id (r6: the id a claim or bill of this contact names)",
  [OPEN, "appt.status=BOOKED"], ["appt.status:=ARRIVED", "intake.done:=true", "appt.visitId:=$visit"], "case owner; identity verified; signed by this contact's patient, or by the verified personal representative who asked for a patient who cannot sign; r8: the signature is bound to the patient, this contact (contact.ref) and the record's revision",
  "signed intake form", "MSMM", ["signed_intake_form"]),
 ("MS11", ["778"], "KEY", "notify", "laboratory result received for this patient routed to the ordering clinician, in every status: before the contact is opened, while it is open, and after it closed or was withdrawn (the contact cannot close normally while it is unrouted)",
  [], ["result.routed:=true", "result.routedTo:=$orderer"], "only a result for this contact's patient, only to its ordering clinician, named by KEY as a canonical id equal to the result's orderer (r5: a blank, padded, capitalised or invisible orderer can never be matched), who must be a physician on the office's roster and not the patient, the requester, the proxy, on the patient's conflict list or (r6) a recipient the privacy officer declined for this record (r7: on the merits, or for paperwork not yet lifted) (anything else goes to the clinician on duty, MS31)", "routing log", "XXXX", None),
 ("MS31", ["778"], "KEY", "notify", "laboratory result for this patient not yet routed to its ordering clinician routed to the clinician on duty (KEY's fallback whenever MS11 cannot route it: no orderer on the result, an orderer that is not a canonical id, outside the office's physician roster, or on the patient's side), in every status: before the contact is opened, while it is open, and after it closed or was withdrawn",
  [], ["result.routed:=true", "result.routedTo:=clinician on duty"], "only a result for this contact's patient; only while the result is not yet marked routed (r5: no orderer value, blank, invisible or look-alike, can leave a result with no clinician)", "routing log", "XXXX", None),
 ("MS12", ["786", "776", "781", "782"], "medical secretary", "update",
  "practitioner's dictated diagnosis or recommendation transcribed and filed as a new chart entry (appended, never overwriting); the practitioner signs it",
  [OPEN], ["record.entryRefs<<$entryRef", "record.revision+=1"],
  "case owner, never the patient or a conflicted staff member; a new entry reference each time; signed by a physician; r8: the signature is bound to the patient, this contact (contact.ref) and the record's revision", "chart entry", "MSMM", ["practitioner_signature"]),
 ("MS13", ["781"], "medical secretary", "update",
  "correction to a filed chart entry added as a signed amendment that points to the original, which stays unchanged in the history",
  [OPEN], ["record.amendments<<$amendRef", "record.amendedEntries<<$entryRef", "record.revision+=1"],
  "case owner, never the patient or a conflicted staff member; only an existing entry; a new amendment reference each time; signed by a physician; r8: the signature is bound to the patient, this contact (contact.ref) and the record's revision",
  "chart amendment", "MSMM", ["practitioner_signature"]),
 ("MS21", ["788"], "medical secretary", "notify", "insurance claim form completed from the named visit and sent to the patient's own insurer on file; the visit is claimed once (r6: remembered on the patient's record across contacts); the amount claimed is the insurer's share, and the patient is billed only the rest (r7, MS22)",
  [OPEN], ["claim.status:=SUBMITTED", "claim.amount:=$amount", "claim.payer:=$payer", "claim.visit:=$visit", "record.claimedVisits<<$visit"],
  "case owner, never the patient or conflicted staff; identity verified; the visit named by its id is the arrival MS10 recorded in this contact or the attended visit of this patient in the practice-management system (declared external authority), never a visit already claimed (r6) and never a visit already billed to the patient (r7: a self-pay bill followed by a claim would collect the fee twice); amount within the visit fee; only to the insurer on file, which the secretary names (visible text, equal to the insurer on file: r5, a blank or invisible insurer on file can never receive a claim) and which the privacy officer has not declined for this record (r6; r7: on the merits, or for paperwork not yet lifted)",
  "claim record", "SSMM", None),
 ("MS22", ["787", "782"], "medical secretary", "invoice", "bill for the named visit issued to the patient (statement prepared from the fee schedule) for the patient's share only (r7, LC-D45a): the fee less the insurer's share claimed in this contact, or less what the insurer paid on a decided claim, or the full fee for a visit never claimed; never a second collection; the visit is billed once (r6: remembered on the patient's record across contacts)",
  [OPEN], ["bill.status:=ISSUED", "bill.due:=$due", "bill.paid:=0", "bill.visit:=$visit", "record.billedVisits<<$visit"],
  "case owner, never the patient or conflicted staff; identity verified (r5); the visit named by its id is the arrival MS10 recorded in this contact or the attended visit of this patient in the practice-management system (declared external authority), never a visit already billed (r6); r7: the amount due ($due, at least 0.01) equals exactly the fee less the amount claimed for this visit in this contact (claim.visit), or the fee less visit.insurerPaid when the practice-management system shows the visit's claim decided (PAID, PARTIALLY_PAID, DENIED), or the full fee only for a visit never claimed (not on record.claimedVisits, no claim status, not claimed in this contact); a visit claimed or paid in full has nothing left to bill, and a visit claimed in an earlier contact is billed only once its claim shows as decided; r8 (OPUS7-MS-BILL-01): the amount due is never above the visit fee, and an insurer payment below 0 (a recoupment) or above the fee is no decided share, so the bill waits for the practice-management system to be corrected", "statement", "SSMM", None),
 ("MS23", ["787"], "medical secretary", "reconcile",
  "patient payment received and receipted against the bill (part payments allowed, never more than the balance, each receipt number once)",
  [OPEN, "bill.status=ISSUED"], ["bill.paid+=$amount", "bill.receipts<<$receipt"],
  "case owner, never the patient or conflicted staff; identity verified (r5); each receipt number (a canonical id) once", "receipt", "SSMM", None),
 ("MS24", ["784", "782"], "medical secretary", "acquire",
  "office or clinic supplies ordered within the office's limit for the contact, approved by the budget holder (never the person ordering)",
  [OPEN], ["supply.spent+=$amount", "supply.poNumbers<<$po"],
  "a present secretary on the roster; approval by the named budget holder; within the remaining limit; each purchase order number once",
  "purchase order", "MSAM", None),
 ("MS25", ["789", "782"], "medical secretary", "transform", "letter, referral or report drafted for the physician from their notes; addressee recorded; the addressee is a treatment provider on the office's list or the patient's insurer on file, never a recipient the privacy officer declined for this record (r6: a letter to anyone else is a records release, MS14-MS19); r7 (SON6-MS-22): as many letters as needed in a contact, one at a time (the next is drafted once the last is sent), each under a new letter reference kept on the contact",
  [OPEN], ["doc.status:=DRAFTED", "doc.ref:=$docRef", "doc.addressee:=$addressee", "contact.letters<<$docRef"], "case owner, never the patient or conflicted staff; addressee authorised for the letter's purpose without a release (treatment: office.treatmentProviders; payment: the insurer on file) and not on record.declinedRecipients (r6) nor declined for paperwork without a lift (r7); r7: no other letter of this contact drafted and unsent; a letter reference not used before in this contact",
  "draft", "SSMM", None),
 ("MS26", ["789", "783"], "medical secretary", "notify", "correspondence sent only after the physician signs the final text and addressee, by a named secure channel (r7: secure e-mail, secure fax or registered mail); the addressee is checked again at sending (r6: still a treatment provider on the office's list or the insurer on file, and not declined by the privacy officer in the meantime); each sent letter is kept on the contact (r7)",
  [OPEN, "doc.status=DRAFTED"], ["doc.status:=SENT", "doc.channel:=$channel", "contact.lettersSent<<@doc.ref"], "case owner; physician-signed (the signature bound to this letter's reference and addressee; r8, OPUS7-MS-LET-01/02: also to the patient, this contact (contact.ref) and the record's revision, since letter references are unique only within a contact); only to the signed addressee, which is authorised for the letter's purpose and not on record.declinedRecipients (r6) nor declined for paperwork without a lift (r7) at the moment of sending", "correspondence log", "MSMM",
  ["physician_signature"]),
 ("MS32", ["777"], "privacy officer", "update",
  "contact that was never opened closed as not opened, when its set-up is refused at opening or the caller left without it being opened, so no contact is left with no way to end; the requester asks again in a new contact",
  [f"{C}.status=NEW"], [f"{C}.status:=CLOSED", f"{C}.outcome:=NOT_OPENED", f"{C}.closedBy:=$actor", f"{C}.closeReason:=$reason"],
  "the privacy officer or the deputy (any privacy officer when the office's set-up names neither), never the patient, requester, proxy or conflicted staff; only a contact still NEW; results are still routed and revocations still recorded after it (MS11, MS31, MS16)",
  "closure note", "SSMM", None),
] + ms_ops
ms_g.update({
 "MS01": open_guards(C, "office.secretaries", MS_CARRIED, "record.contactRefs") + ["office.supplyLimit>=10", "office.supplyLimit<=100000",
                                                              "office.visitFee>=5", "office.visitFee<=10000", TEXT("office.budgetHolder"),
                                                              IDLIST("office.physicians"), IDLIST("record.entryRefs"), IDLIST("record.amendedEntries"),
                                                              IDLIST("office.treatmentProviders"), IDLIST("record.claimedVisits"), IDLIST("record.billedVisits"),
                                                              "contact.optedOut! OR contact.optedOut=true OR contact.optedOut=false",
                                                              "result.routed! OR result.routed=true OR result.routed=false"],
 "MS04": ["contact.clinicianAlerted! OR contact.clinicianAlerted?"],
 "MS05": ["contact.emergencyCalls! OR contact.emergencyCalls>=0"],
 "MS06": OWNER + NOT_SUBJ + ["contact.identityVerified=true", PB],
 "MS07": ["contact.optedOut! OR contact.optedOut=false", "appt.patientId=@contact.patientId", PB],
 "MS08": OWNER + NOT_SUBJ + ["contact.identityVerified=true", "order.patientId=@contact.patientId", "$orderSigner=@order.signedBy", "$orderSigner in @office.physicians", "order.signedBy in @office.physicians",
                            "order.signedBy!=@contact.patientId", "order.signedBy!=@contact.requesterId", "order.signedBy!=@contact.proxyId",
                            CONF("order.signedBy"), PB],
 "MS09": [SIDE, PB],
 "MS10": OWNER + NOT_SUBJ + ["contact.identityVerified=true", "appt.patientId=@contact.patientId", "contact.requesterId=@contact.patientId OR contact.proxyVerified=true", PB,
          "visit.id! OR $visit!=@visit.id OR visit.patientId=@contact.patientId"],
 "MS11": ["result.patientId=@contact.patientId", PB, "$orderer=@result.orderingClinician", "office.physicians>=[]", "$orderer in @office.physicians", DECL_OK("$orderer"), PAPER_OK("$orderer")] + ORDERER_OK,
 "MS31": ["result.patientId=@contact.patientId", PB, "result.routed! OR result.routed!=true"],
 "MS12": OWNER + NOT_SUBJ + [IDV, "record.entryRefs! OR $entryRef nin @record.entryRefs", "record.amendments! OR $entryRef nin @record.amendments", PB, RB] + SIGNER_OK,
 "MS13": OWNER + NOT_SUBJ + [IDV, "$entryRef in @record.entryRefs", "record.amendments! OR $amendRef nin @record.amendments", "$amendRef nin @record.entryRefs", PB, RB] + SIGNER_OK,
 "MS21": OWNER + NOT_SUBJ + [IDV, VISIT_OK, "record.claimedVisits! OR $visit nin @record.claimedVisits", "visit.id! OR $visit!=@visit.id OR visit.claimStatus!", "$amount<=@office.visitFee", PB,
                            "record.billedVisits! OR $visit nin @record.billedVisits", "visit.id! OR $visit!=@visit.id OR visit.billStatus!",
                            TEXT("patient.insurer"), "$payer=@patient.insurer", DECL_OK("patient.insurer"), PAPER_OK("patient.insurer")],
 "MS22": OWNER + NOT_SUBJ + [IDV, VISIT_OK, "record.billedVisits! OR $visit nin @record.billedVisits", "visit.id! OR $visit!=@visit.id OR visit.billStatus!", PB,
                            "$due<=@office.visitFee"] + NET_DUE,  # r8 (OPUS7-MS-BILL-01): never above the fee, as MS21
 "MS23": OWNER + NOT_SUBJ + [IDV, "$amount<=@bill.due-@bill.paid", "bill.receipts! OR $receipt nin @bill.receipts", PB],
 "MS24": ["$actor in @office.secretaries", "$actor nin @contact.absentStaff", "$approver=@office.budgetHolder",
          "$amount<=@office.supplyLimit-@supply.spent", "supply.poNumbers! OR $po nin @supply.poNumbers"],
 "MS25": OWNER + NOT_SUBJ + [PB, DECL_OK("$addressee"), PAPER_OK("$addressee"), "$addressee in @office.treatmentProviders OR $addressee=@patient.insurer",
                            "doc.status! OR doc.status=SENT", "contact.letters! OR $docRef nin @contact.letters"],
 "MS32": ["$actor=@office.privacyOfficer OR $actor=@office.deputyPrivacyOfficer OR office.privacyOfficer! AND office.deputyPrivacyOfficer!"] + NOT_SUBJ,
 "MS26": OWNER + NOT_SUBJ + [IDV, PB, DECL_OK("doc.addressee"), PAPER_OK("doc.addressee"), "doc.addressee in @office.treatmentProviders OR doc.addressee=@patient.insurer"] + SIGNER_OK,
})
ms_p.update({
 "MS01": {"purpose": "enum APPOINTMENT|RECORDS|BILLING|OFFICE"}, "MS06": {"slot": "text"}, "MS08": {"slot": "text", "orderSigner": "id"},
 "MS11": {"orderer": "id"},
 "MS12": {"entryRef": "id", "signedBy": "id"}, "MS13": {"entryRef": "id", "amendRef": "id", "signedBy": "id"},
 "MS26": {"signedBy": "id", "channel": "enum SECURE_EMAIL|SECURE_FAX|REGISTERED_MAIL"},
 "MS21": {"amount": "num 1..100000", "payer": "text", "visit": "id"}, "MS22": {"visit": "id", "due": "num 0.01..100000"}, "MS10": {"visit": "id"},
 "MS23": {"amount": "num 0.01..100000", "receipt": "id"}, "MS24": {"amount": "num 0.01..100000", "po": "id"},
 "MS25": {"docRef": "id", "addressee": "text"}, "MS32": {"reason": "enum SETUP_REFUSED|CALLER_LEFT"},
})
ms_r.update({"MS04": ["clinician on duty"], "MS05": ["emergency services (990)"], "MS07": "@contact.patientId", "MS11": "@result.orderingClinician", "MS31": ["clinician on duty"],
             "MS21": "@patient.insurer", "MS26": "@doc.addressee"})
ms_b.update({"MS04": "2:clinician", "MS05": "2:emergency", "MS06": "2:routine"})

MS_INIT = {
 "contact": {"status": "NEW", "patientId": "P-100", "requesterId": "P-100", "proxyId": "NONE", "ref": "ct-1"},  # r8: the contact log's reference
 "patient": {"id": "P-100", "dob": "1980-04-02", "mrn": "MRN-100", "insurer": "Payer-A", "conflictedStaff": ["ms9"]},
 "record": {"patientId": "P-100", "entryRefs": ["e-1"], "revision": 0},  # r8: the chart's revision is required at set-up
 "office": {"secretaries": ["ms1", "ms2", "ms3"], "privacyOfficer": "po1", "deputyPrivacyOfficer": "po2", "budgetHolder": "pm1",
            "decisionWindowMinutes": 60, "supplyLimit": 500, "visitFee": 80, "physicians": ["p1"],
            "recipientRegistry": ["Dr-Lee Clinic", "Dr-Shah Cardiology", "Other Clinic"],
            "treatmentProviders": ["Dr-Shah Cardiology", "Dr-Lee Clinic"]},
 "order": {"patientId": "P-100", "signedBy": "p1", "test": "CBC"},
 # r6: no practice-management visit in the base set-up (the first positive scenario claims the visit MS10 records in the contact);
 # MS_VISIT is the attended visit of an earlier day, given only to the contacts that claim or bill it
}
MS_VISIT = {"id": "v-1", "patientId": "P-100", "status": "ATTENDED"}
msi = lambda **kw: nested(MS_INIT, kw)
PROXY_INIT = msi(contact__requesterId="R-200", contact__proxyId="R-200")

REC_, SC_ = "Dr-Lee Clinic", "LABS"
O = lambda purpose, by="ms1": E("MS01", {"purpose": purpose}, by=by)
VER = lambda by="ms1": E("MS02", {"dob": "1980-04-02", "mrn": "MRN-100"}, by=by)
PROXV = lambda by="ms1": E("MS03", {"docType": "POWER_OF_ATTORNEY"}, by=by)
REQ = lambda at, by="ms1", rec=REC_, sc=SC_: E("MS14", {"recipient": rec, "scope": sc}, by=by, at=at)
CONS = lambda at, by="P-100", rec=REC_, sc=SC_, exp=100000: E("MS15", {"recipient": rec, "scope": sc, "expiresAt": exp}, by=by, at=at)
REVOKE = lambda by="P-100", at=None: E("MS16", None, by=by, at=at)
APP = lambda at, by="po1": E("MS17", None, by=by, at=at)
DECL = lambda at, by="po1": E("MS18", {"reason": "NOT_COVERED"}, by=by, at=at)
SEND = lambda at, by="ms1", rec=REC_, sc=SC_: E("MS19", {"recipient": rec, "scope": sc, "channel": "SECURE_EMAIL"}, by=by, at=at)
REFUSE = lambda reason, at, by="ms1", to="P-100": E("MS20", {"reason": reason}, msg=(to, "records release not sent: " + reason), by=by, at=at)
ABS = lambda by="ms2": E("MS27", msg=("practice manager", "contact owner absent"), by=by)
HAND = lambda to, by="ms1": E("MS28", {"to": to}, by=by)
WD = lambda by="P-100": E("MS29", by=by)
CL = lambda by="ms1", to="P-100": E("MS30", msg=(to, "contact outcome"), by=by)
ALERT = lambda by="ms1": E("MS04", msg=("clinician on duty", "caller reports chest pain"), by=by)
EMERG = lambda by="ms1", at=None: E("MS05", msg=("emergency services (990)", "visitor collapsed in the waiting room"), by=by, at=at)
BOOK = lambda by="ms1": E("MS06", {"slot": "Tue 09:30"}, by=by)
REMIND = E("MS07", msg=("P-100", "appointment reminder"))
TEST = E("MS08", {"slot": "Wed 08:00", "orderSigner": "p1"}, by="ms1")
OPTOUT = lambda by="P-100": E("MS09", by=by)
INTAKE = E("MS10", {"visit": "v-1"}, att=["signed_intake_form"], by="ms1")  # r6: the visit id is recorded
ROUTE = E("MS11", {"orderer": "p1"}, msg=("p1", "laboratory result received"))
ENTRY = lambda ref="e-2", sig="p1": E("MS12", {"entryRef": ref, "signedBy": sig}, att=["practitioner_signature"], by="ms1")
AMEND = E("MS13", {"entryRef": "e-2", "amendRef": "a-1", "signedBy": "p1"}, att=["practitioner_signature"], by="ms1")
CLAIM = lambda amt=80, payer="Payer-A", visit="v-1": E("MS21", {"amount": amt, "payer": payer, "visit": visit}, msg=("Payer-A", "insurance claim"), by="ms1")
BILLV = lambda visit="v-1", due=80: E("MS22", {"visit": visit, "due": due}, by="ms1")  # r7: the patient's share
BILL = BILLV()
PAY = lambda amt, r: E("MS23", {"amount": amt, "receipt": r}, by="ms1")
SUPPLY = lambda amt=120, po="po-1": E("MS24", {"amount": amt, "po": po}, by="ms1", approval="pm1")
DRAFT = E("MS25", {"docRef": "l-1", "addressee": "Dr-Shah Cardiology"}, by="ms1")
SENDDOC = E("MS26", {"signedBy": "p1", "channel": "SECURE_FAX"}, msg=("Dr-Shah Cardiology", "referral letter"), att=["physician_signature"], by="ms1")
PDECL = lambda at, by="po1", reason="NO_VALID_AUTHORISATION": E("MS33", {"reason": reason}, by=by, at=at)  # r7 (LC-D45b)
CLOSED = {"contact.status": "CLOSED"}

ms_sc = [
 ("S1-appointment-visit-results-chart-billing", None, None, msi(result__patientId="P-100", result__orderingClinician="p1"),
  # r7 (SON6-MS-19/20): the insurer is claimed its share (60) and the patient billed only the rest (20), paid in two parts
  [O("APPOINTMENT"), VER(), BOOK(), REMIND, TEST, INTAKE, ROUTE, ENTRY(), AMEND, CLAIM(60), BILLV(due=20), PAY(15, "r-1"), PAY(5, "r-2"), CL()],
  [(2, {"appt.status": "BOOKED"}), (5, {"appt.status": "ARRIVED"}), (8, {"record.revision": 2, "record.amendedEntries": ["e-2"]}), (10, {"bill.due": 20}), (12, {"bill.paid": 20})],
  dict(CLOSED, **{"record.entryRefs": ["e-1", "e-2"], "record.amendments": ["a-1"], "claim.status": "SUBMITTED", "claim.amount": 60, "bill.due": 20, "result.routed": True, "order.testBooked": True}),
  [("P-100", "appointment reminder"), ("p1", "laboratory result received"), ("Payer-A", "insurance claim"), ("P-100", "contact outcome")]),
 ("S2-billing-call-for-an-attended-visit", None, None, msi(visit=copy.deepcopy(MS_VISIT)),
  [O("BILLING"), VER(), CLAIM(60), BILLV(due=20), PAY(20, "r-9"), CL()], [(3, {"bill.due": 20, "bill.paid": 0})], dict(CLOSED, **{"bill.paid": 20}),
  [("Payer-A", "insurance claim")]),
 ("S3-office-task-supplies-and-signed-referral-letter", None, None, msi(),
  [O("OFFICE"), SUPPLY(), SUPPLY(200, "po-2"), DRAFT, VER(), SENDDOC, CL()], [(2, {"supply.spent": 320})], dict(CLOSED, **{"doc.status": "SENT"}),
  [("Dr-Shah Cardiology", "referral letter")]),
 ("S4-records-release-patient-requester", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2), SEND(3), CL()], [(4, {"release.status": "APPROVED", "release.approvedBy": "po1"})],
  dict(CLOSED, **{"release.status": "SENT", "release.log": [REC_]}), [("P-100", "contact outcome")]),
 ("S5-records-release-asked-by-verified-proxy", None, None, PROXY_INIT,
  [O("RECORDS"), VER(), PROXV(), REQ(0), CONS(1, "R-200"), APP(2), SEND(3), CL(to="R-200")], [(2, {"contact.proxyVerified": True})],
  dict(CLOSED, **{"release.status": "SENT", "consent.signedBy": "R-200"}), [("R-200", "contact outcome")]),
 ("S6-release-declined-and-remembered", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), DECL(2), CL()], [(4, {"record.declinedRecipients": [REC_]})], dict(CLOSED, **{"release.status": "DECLINED"}), []),
 ("S7-authorisation-revoked-release-closed-with-notice", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2), REVOKE(at=3), REFUSE("AUTHORISATION_REVOKED", 4), CL()], [(5, {"consent.status": "REVOKED"})],
  dict(CLOSED, **{"release.status": "REFUSED", "release.refusalReason": "AUTHORISATION_REVOKED"}), [("P-100", "records release not sent: AUTHORISATION_REVOKED")]),
 ("S8-privacy-officer-silent-deputy-decides-after-window", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(61, "po2"), SEND(62), CL()], [(4, {"release.approvedBy": "po2"})], dict(CLOSED, **{"release.status": "SENT"}), []),
 ("S9-no-decision-in-window-release-closed-with-notice", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), REFUSE("NOT_DECIDED_IN_TIME", 61), CL()], [(4, {"release.status": "REFUSED"})], CLOSED,
  [("P-100", "records release not sent: NOT_DECIDED_IN_TIME")]),
 ("S9b-authorisation-never-signed-release-closed-with-notice", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), REFUSE("NO_AUTHORISATION", 60), CL()], [(3, {"release.refusalReason": "NO_AUTHORISATION"})], CLOSED, []),
 ("S9c-authorisation-past-end-time-release-closed-with-notice", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1, exp=10), APP(2), REFUSE("AUTHORISATION_EXPIRED", 11), CL()], [(5, {"release.refusalReason": "AUTHORISATION_EXPIRED"})], CLOSED, []),
 ("S10-symptoms-to-clinician-and-990-calls", None, None, msi(),
  [O("APPOINTMENT"), ALERT(), EMERG(at=1), EMERG("ms2", 2), ALERT("ms3"), CL()], [(3, {"contact.emergencyCalls": 2})],
  dict(CLOSED, **{"contact.clinicianAlerted": True, "contact.emergencyCallLog": {"times": [1, 2]}}),
  [("clinician on duty", "caller reports chest pain"), ("emergency services (990)", "visitor collapsed in the waiting room")]),
 ("S11-request-withdrawn-by-the-requester", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), WD()], [(3, {"consent.status": "ACTIVE"})], dict(CLOSED, **{"contact.outcome": "WITHDRAWN", "contact.withdrawnById": "P-100"}), []),
 ("S12-patient-opts-out-of-reminders", None, None, msi(),
  [O("APPOINTMENT"), VER(), BOOK(), OPTOUT(), CL()], [(3, {"contact.optedOut": True})], dict(CLOSED, **{"appt.status": "BOOKED"}), []),
 ("S13-owner-absent-colleague-reports-another-takes-over", None, None, msi(),
  [O("APPOINTMENT"), ABS("ms2"), HAND("ms3", "ms2"), VER("ms3"), BOOK("ms3"), CL("ms3")],
  [(1, {"contact.absentStaff": ["ms1"], "contact.absenceReporters": ["ms2"]}), (2, {"contact.assignedTo": "ms3"})], dict(CLOSED, **{"contact.closedBy": "ms3"}),
  [("practice manager", "contact owner absent")]),
 ("S14-owner-hands-over-to-a-colleague", None, None, msi(),
  [O("RECORDS"), HAND("ms2"), VER("ms2"), REQ(0, "ms2"), CONS(1), APP(2), SEND(3, "ms2"), CL("ms2")], [(1, {"contact.assignedTo": "ms2"})],
  dict(CLOSED, **{"release.status": "SENT"}), []),
 ("S15-revocation-recorded-after-the-contact-closed", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2), SEND(3), CL(), REVOKE()], [(6, CLOSED)], dict(CLOSED, **{"consent.status": "REVOKED"}), []),
 ("S16-owner-absent-colleague-closes-pending-release-with-notice", None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), ABS("ms2"), REFUSE("NO_AUTHORISATION", 60, "ms2"), CL("ms2")], [(3, {"contact.absentStaff": ["ms1"]})],
  dict(CLOSED, **{"contact.closedBy": "ms2"}), []),
 ("S17-990-call-before-a-contact-is-opened", None, None, msi(), [EMERG("ms2")], [(0, {"contact.emergencyCalls": 1})],
  {"contact.status": "NEW", "contact.emergencyCalls": 1}, [("emergency services (990)", "visitor collapsed in the waiting room")]),
 ("S18-owner-absent-colleague-hands-to-ms2", None, None, msi(),
  [O("APPOINTMENT"), ABS("ms3"), HAND("ms2", "ms3"), CL("ms2")], [(2, {"contact.assignedTo": "ms2"})], CLOSED, []),
]


def sc(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


def ev_of(spec, sid):
    return sc(spec, sid)[4]


S1, S4 = "S1-appointment-visit-results-chart-billing", "S4-records-release-patient-requester"
S3, S5, S7 = "S3-office-task-supplies-and-signed-referral-letter", "S5-records-release-asked-by-verified-proxy", "S7-authorisation-revoked-release-closed-with-notice"
S12, S13, S14 = "S12-patient-opts-out-of-reminders", "S13-owner-absent-colleague-reports-another-takes-over", "S14-owner-hands-over-to-a-colleague"
S2, S6, S8, S9, S10, S11 = ("S2-billing-call-for-an-attended-visit", "S6-release-declined-and-remembered", "S8-privacy-officer-silent-deputy-decides-after-window",
                           "S9-no-decision-in-window-release-closed-with-notice", "S10-symptoms-to-clinician-and-990-calls", "S11-request-withdrawn-by-the-requester")
MS = {"code": "43-6013.00", "pilotRoles": ["MD-R03 appointment/referral coordination", "MD-R01 member services"],
 "purpose": "Run the front office of a clinic: answer and route contacts, pass symptoms to a clinician and call 990 when needed, book visits and tests, take intake, file and correct chart entries without overwriting, release records only on a valid authorisation, and handle claims, bills, supplies and correspondence.",
 "actors": ["Medical secretary (case owner and colleagues on the roster)", "Patient or personal representative", "Privacy officer and deputy",
            "Practice manager (budget holder)", "Physician", "Payer or insurer", "KEY (reminders, result routing)"],
 "groups": [("G01", "Front desk and communications", ["777", "779", "778", "783"]), ("G02", "Scheduling", ["775", "20438"]),
            ("G03", "Intake and records", ["780", "781", "786", "776"]), ("G04", "Claims and billing", ["788", "787"]),
            ("G05", "Office administration", ["782", "784", "789"])],
 "journey": ["Answer the call or greet the visitor and open a contact",
             ("Find out what is needed", "what is needed?", ["appointment", "records request", "billing", "office task"]),
             ("Check for urgent symptoms", "routine, clinician or emergency?", ["routine", "clinician", "emergency"]),
             "Verify the patient's identity and any personal representative's authority",
             "Book and confirm the visit or test; on arrival take intake",
             ("Decide a records release", "authorised, in force and in scope?", ["release", "decline", "refuse with notice"]),
             "Route results, transcribe and correct chart entries; claim, bill and receipt; order supplies; send signed correspondence",
             ("Close the contact", "how does it end?", ["completed", "withdrawn"])],
 "ops": ms_ops, "guards": ms_g, "params": ms_p, "recipients": ms_r, "branch": ms_b,
 "decides": {"MS01": (1, "purpose", {"APPOINTMENT": "appointment", "RECORDS": "records request", "BILLING": "billing", "OFFICE": "office task"})},
 "repeatable": ["MS04", "MS05", "MS12", "MS13", "MS16", "MS23", "MS24", "MS25", "MS26", "MS27", "MS28"],
 "requiresMessage": ["MS04", "MS05", "MS20", "MS27", "MS30"], "critical": ["MS07", "MS11", "MS31"],
 "approvers": {"MS24": ["practice manager"]},
 "attestRoles": {"signed_intake_form": "patient or personal representative", "practitioner_signature": "physician", "physician_signature": "physician"},
 "attestSigner": {"signed_intake_form": "@contact.requesterId", "practitioner_signature": "$param.signedBy", "physician_signature": "$param.signedBy"},
 # r8 (LC-D48, OPUS7-MS-LET-01/02, class sweep): every signature of the record is bound to the patient, this contact (contact.ref, new to the
 # record at MS01) and the record's revision (required at MS01), plus, for a letter, that letter's reference and addressee
 "bind": {"MS10": ["contact.patientId", "contact.ref", "record.revision"], "MS12": ["record.patientId", "contact.ref", "record.revision"],
          "MS13": ["record.patientId", "contact.ref", "record.revision"],
          "MS26": ["contact.patientId", "contact.ref", "record.revision", "doc.ref", "doc.addressee"]},
 "externalAuthorities": {"order.signedBy": "the ordering physician's signature on the test order in the clinic's electronic health record (the secretary books from it, never writes it)",
                         "visit.id": "r6: the visit record of an earlier attended visit in the clinic's practice-management system (its id; the secretary claims and bills from it, never writes it)",
                         "visit.status": "r6: the attendance status of that visit in the clinic's practice-management system (ATTENDED is set by the clinic's check-in, not by the secretary in this contact)",
                         "visit.patientId": "r6: the patient of that visit in the clinic's practice-management system",
                         "visit.claimStatus": "r6/r7: the status of an insurance claim on that visit in the clinic's practice-management system (SUBMITTED while undecided; PAID, PARTIALLY_PAID or DENIED once the insurer decided)",
                         "visit.insurerPaid": "r7: what the insurer paid on that visit's decided claim, as posted in the clinic's practice-management system from the remittance (0 when denied)",
                         "visit.billStatus": "r6: the status of a patient bill on that visit in the clinic's practice-management system"},
 "people": {"ms1": ("medical secretary", []), "ms2": ("medical secretary", []), "ms3": ("medical secretary", []), "ms9": ("medical secretary", []),
            "po1": ("privacy officer", []), "po2": ("privacy officer", []), "pm1": ("practice manager", []), "p1": ("physician", []),
            "p7": ("physician", []), "p9": ("physician", []),
            "P-100": ("patient or personal representative", []), "R-200": ("patient or personal representative", []),
            "100234": ("patient or personal representative", [])},
 "scenarios": ms_sc,
 "dutyStates": {"G01": ["RECEIVED", "IDENTIFIED", "ROUTED", "ESCALATED", "EMERGENCY_CALLED"], "G02": ["REQUESTED", "BOOKED", "CONFIRMED", "ARRIVED", "OPTED_OUT"],
                "G03": ["INTAKE_DONE", "ENTRY_FILED", "AMENDED", "RELEASE_REQUESTED", "RELEASED", "DECLINED"], "G04": ["CLAIM_SUBMITTED", "BILLED", "PART_PAID", "PAID"],
                "G05": ["LIMIT_SET", "ORDER_APPROVED", "DRAFTED", "SIGNED_AND_SENT"]},
 "dataObjects": [("Contact", True, ["G01"], ["patientId", "requesterId", "proxyId", "assignedTo", "absentStaff", "status", "outcome", "emergencyCallLog"]),
                 ("Appointment", True, ["G02"], ["patientId", "slot", "status", "confirmed"]),
                 ("Release authorisation", True, ["G01", "G03"], ["patientId", "recipient", "scope", "expiresAt", "signedBy", "status", "revokedBy"]),
                 ("Records release", True, ["G01"], ["recipient", "scope", "requestedAt", "approvedBy", "status", "refusalReason", "log"]),
                 ("Chart", False, ["G03"], ["patientId", "entryRefs", "amendments", "amendedEntries", "revision", "declinedRecipients", "claimedVisits", "billedVisits", "contactRefs"]),
                 ("Bill", True, ["G04"], ["visit", "due", "paid", "receipts", "status"])],
 "measures": [("results routed same day", "results routed to the orderer within 24 hours / results received", "higher"),
              ("release decided in window", "release requests decided by the privacy officer within the office's window / requests", "higher"),
              ("releases without a valid authorisation", "records sent with the authorisation revoked, expired or not naming the recipient (target 0)", "lower"),
              ("990 calls refused", "emergency calls the system refused while a contact was open (target 0)", "lower")],
 "boundaries": ["The secretary never gives clinical advice or triage: symptoms go to the clinician on duty (MS04) and danger to 990 (MS05), each open to any secretary while the contact is not closed.",
                "Records leave only on the patient's signed authorisation in force, naming the recipient and covering the scope, approved by the privacy officer, with identity (and any representative's authority) verified first; physician-signed letters go only to a treatment provider on the office's list or the insurer on file, and no channel reaches a recipient the privacy officer declined (r6; r7: a merits decline permanently, a paperwork decline until a release to that recipient is approved on a valid authorisation).",
                "No staff member handles a contact about themselves or a family member (patient.conflictedStaff, exact staff ids); chart corrections are appended amendments, never overwrites."],
 "tt": ("OPEN_QUESTION", "Which Trinidad and Tobago rules govern disclosure of health records (Data Protection Act 2011 provisions in force, Medical Board guidance) are not confirmed here from primary text (D8); Med Domain counsel to confirm. Emergency number (r5, open): MS05 models a call to 990; a reviewer (LC-D36 round 1) stated that 990 reaches the Fire Service and that 811 is the ambulance number in Trinidad and Tobago. Neither number is confirmed here from a primary source, so which number a clinic must call for a medical emergency (990, 811 or another) stays an open question for Med Domain before any code-ready use; the model's behaviour is unchanged."),
}
MS["knownLimitations"] = LAW_KLS("MS", "MS15, MS17, MS19") + [
 {"id": "KL-MS-1", "severity": "minor", "description": (
  "Absence is recorded only for the contact's owner (MS27, by a present colleague, sent to the practice manager). A false report hands the contact "
  "to someone else; the reporter can never be the new owner (MS28) and the practice manager is told. Other staff absences are not recorded: an "
  "absent privacy officer is covered by the deputy after the decision window (MS17/MS18) and, failing both, by closing the release with a notice "
  "(MS20 NOT_DECIDED_IN_TIME).")},
 {"id": "KL-MS-2", "severity": "minor", "description": (
  "One records release per contact: a further release is a new contact. Recipients are ids from the office's recipient registry "
  "(office.recipientRegistry, kept by the privacy officer), so a respelt name is refused, not matched; merits declines are remembered on the "
  "patient's record by registry id (record.declinedRecipients) across contacts; a release closed for process reasons (MS20) is not a decline and may be asked again. "
  "r6 (OPUS5-MS-LEG-01/02): a recipient on record.declinedRecipients is reached by no outgoing channel of the record, in the same contact "
  "or any later one: no release request or release (MS14, MS17, MS19), no letter, referral or report (MS25 when drafted and MS26 again "
  "when sent, so a decline made between draft and send also holds), no insurance claim to a declined insurer on file (MS21) and no result "
  "routing to a declined orderer (MS11; the result then goes to the clinician on duty, MS31). The decline is by recipient, not by scope: "
  "a provider declined for one release gets no letter of this record afterwards, and nothing in KEY lifts a decline (the physician's "
  "letter goes to another provider on the treatment list, or the privacy officer's decision is changed outside KEY and the set-up "
  "corrected). Not outbound to a recipient and so not checked: the clinician on duty and 990 (MS04, MS05), the patient's reminder (MS07) "
  "and the notices to the requester (MS20, MS30), which carry no records. "
  "r7 (LC-D45b, replaces 'nothing in KEY lifts a decline' above for paperwork declines): two kinds of decline. A decline on the merits "
  "(MS18, reasons NOT_COVERED and NOT_MINIMUM_NECESSARY) is permanent: record.declinedRecipients, every channel above, lifted only "
  "outside KEY. A decline for a paperwork reason (MS33, reasons NO_VALID_AUTHORISATION and NO_AUTHORISATION) goes on "
  "record.paperworkDeclines and blocks the same channels (MS11, MS19, MS21, MS25, MS26) until a valid authorisation for that recipient "
  "is recorded, which in KEY means: the patient (or verified representative) signs a fresh authorisation naming that recipient (MS15, "
  "after a new release request, MS14, which a paperwork decline does not block) and the privacy officer approves the release on it while "
  "it is in force (MS17); the approval appends the recipient to record.paperworkLifts and the block is lifted in this and every later "
  "contact. Signing alone does not lift it (the privacy officer judged the earlier paperwork invalid and must judge the new one: KEY "
  "cannot judge legal validity, KL-MS-LAW-1); an expired, revoked or other recipient's authorisation cannot be approved and lifts "
  "nothing; a lift entry never lifts a merits decline. Every paperwork decline clears record.paperworkLifts (the engine cannot remove "
  "one entry), so no lift outlives a newer paperwork decline; the cost, fail closed, is that another recipient lifted earlier is "
  "blocked again until a release to it is approved again. Both lists are carried across contacts and typed at MS01 and are trusted "
  "as the record's own memory: a set-up that drops a recipient from a decline list, or adds one to the lift list, is not detected. "
  "r7 (OPUS6-MS-N2): the office's lists must spell one organisation with the same id on the recipient registry and on the treatment "
  "list (office.recipientRegistry, office.treatmentProviders): KEY matches exact ids, so an organisation listed under two spellings is "
  "two recipients to KEY and a decline of one does not stop letters to the other (a set-up error KEY cannot detect). r8 (OPUS7-MS-PW-01): "
  "the paperwork reason is the privacy officer's judgement; KEY refuses NO_AUTHORISATION (none signed) only while an authorisation in "
  "force naming this recipient and scope is on file, and NO_VALID_AUTHORISATION, with the same effect, stays open to the officer who "
  "judges that authorisation invalid (KL-MS-LAW-1): KEY cannot tell a paperwork judgement from a relabelled merits decline.")},
 {"id": "KL-MS-3", "severity": "minor", "description": (
  "Supplies are ordered within a limit per contact (office.supplyLimit) approved by the named budget holder; a budget holder who never answers "
  "leaves supplies unordered but never blocks closing the contact. Credits, write-offs and collections beyond receipting payments are not "
  "modelled in this core version. r6 (OPUS5-MS-SEED-01): a claim (MS21) or a bill (MS22) names its visit by id ($visit, a canonical id) "
  "and carries it (claim.visit, bill.visit). The visit is either the arrival recorded by MS10 in this contact (appt.visitId, on an "
  "appointment booked by MS06 in this contact) or the attended visit of this patient in the clinic's practice-management system "
  "(visit.id, visit.status ATTENDED, visit.patientId: declared external authorities; KEY never writes them). A visit already claimed or "
  "billed is refused: the record keeps every claimed and billed visit id across contacts (record.claimedVisits, record.billedVisits, "
  "typed at MS01, written only by MS21/MS22), and a practice-management visit that shows any claim or bill status (visit.claimStatus, "
  "visit.billStatus) is also refused. Claim and bill are separate: one claim and one bill per visit (a visit claimed in one contact "
  "may still be billed once in another). KEY trusts the practice-management system's visit record and the record's own claimed/billed "
  "lists as given: a set-up that drops a visit from those lists, or reissues a visit under a new id, is not detected; the claim "
  "amount is bounded by the visit fee, not checked against the insurer's tariff. "
  "r7 (LC-D45a, SON6-MS-19/20; replaces 'a visit claimed in one contact may still be billed' above): the patient is billed only the "
  "patient's share, once, never a second collection of the fee. MS22's amount due must equal exactly: the fee less the amount claimed "
  "from the insurer for this visit in this contact (the claimed amount is the insurer's share as the secretary claims it); or, for a "
  "claim the practice-management system shows as decided (visit.claimStatus PAID, PARTIALLY_PAID or DENIED), the fee less what the "
  "insurer paid (visit.insurerPaid, declared external authority, 0 when denied); or the full fee only for a visit never claimed (not on "
  "record.claimedVisits, no claim status, not claimed in this contact). The amount due is at least 0.01, so a visit claimed or paid in "
  "full is never billed; a visit claimed in an earlier contact whose claim shows no decision is not billed until it does. MS21 refuses "
  "a visit already billed to the patient, so a self-pay bill is never followed by a claim. Not modelled: co-pay, co-insurance and "
  "deductible rules (the split is the claimed amount, not computed from the policy), an insurer paying less than was claimed after the "
  "patient's bill was issued (the bill is not reissued: one bill per visit), refunds, credits, write-offs and collections. One claim and "
  "one bill per contact (MS21/MS22 are not repeatable; one booking and one test per contact too, and there is no cancel or reschedule "
  "op: a further one is a new contact). r7 (OPUS6-MS-N1): the visit id MS10 records is typed by the secretary and is not reconciled "
  "with the practice-management system's id: the secretary must record the arrival under the practice-management system's visit id "
  "when it has one; an arrival recorded under any other id is a second visit to KEY, and the same visit can then be claimed and billed "
  "under both ids in two contacts (KEY refuses only another patient's id and ids already claimed or billed). r8 (OPUS7-MS-BILL-01): "
  "every money value is at least 0 (claim and payment amounts 0.01 or more, the fee and supply limit bounded at MS01, totals posted from 0 "
  "in this contact) and the amount due is never above the visit fee (MS22, as MS21's claim); a practice-management insurer payment below "
  "0 (a recoupment posted as a negative) or above the fee is not a decided share, so the bill waits until that system is corrected.")},
 {"id": "KL-MS-5", "severity": "minor", "description": (
  "The intake form (MS10) is signed by the person who asked (contact.requesterId): the patient, or the verified personal representative of a "
  "patient who cannot sign. A patient who can sign but whose contact was opened by a representative is signed for by the representative; "
  "the contact should then be opened for the patient. A fresh authorisation after an earlier revocation (MS15) replaces the revoked one in "
  "consent.*; every revocation of any authorisation is accepted (MS16 is repeatable, in every status, before open and after close) and "
  "records who revoked last (consent.revokedBy); the history of revocations is the event log, not a counter (no counter shape can refuse one). "
  "A contact cannot close normally while a result for its patient is unrouted (MS30), but routing never depends on the contact: KEY routes "
  "a result to its ordering clinician (MS11), or, whenever MS11 cannot route it (r5: no orderer, an orderer that is not a canonical id, "
  "outside the office's physician roster or on the patient's side), to the clinician on duty (MS31), in every status, also before the contact opens and after it closed or was withdrawn (MS29). A result marked "
  "routed (result.routed) is a mark of the result feed, not of the contact: KEY may set it before the contact opens, so MS01 accepts it "
  "(typed boolean) and MS30 trusts it; MS11/MS31 stay available after close in any case. An authorisation value that is not an object "
  "(consent as text) is refused when the contact opens (MS01); before opening it holds no authorisation to revoke, so MS16 cannot write "
  "over it. r6 sweep (money and close ops): MS30 also trusts result.routed as the feed's mark (above); every other value a money or "
  "close op relies on is written by an op of this contact (appt, bill, claim, supply.spent, release, consent: carried-in values are "
  "refused at MS01) or is a declared set-up value or external authority (visit fee, supply limit, budget holder, insurer on file, "
  "order.signedBy, visit.*). r7 (review_lint RL1): the authorisation status may be carried into a contact only as REVOKED (MS01), "
  "which only ever blocks a release, never enables one; result.routed is the result feed's mark (above).")},
 {"id": "KL-MS-6", "severity": "minor", "description": (
  "Set-up lists (office.secretaries, office.physicians, office.recipientRegistry, patient.conflictedStaff, record.entryRefs, "
  "record.amendments, record.amendedEntries, record.declinedRecipients) are checked at MS01 to be lists (the roster non-empty) whose first "
  "entry begins with an ASCII letter or digit (r5; the ids of the people on the contact, the privacy officers and the budget holder "
  "likewise must begin with a letter or digit, so a blank, left-padded or invisible-first value is refused; the insurer on file is "
  "checked the same way when a claim is made, MS21). The engine "
  "cannot check entries past the first: they are matched only by exact equality with typed actors and with params typed id (canonical "
  "lowercase ids), so a blank, padded, capitalised or invisible entry is matched by no person and no param. r5: no value from the result "
  "feed or the order is matched against a roster on its own: MS11 needs KEY to name the orderer, and MS08 the secretary to name the "
  "order's signer, as a canonical id equal to the feed value, so a blank or invisible roster entry can never receive a result or sign an "
  "order. Conflict-list and roster matching is on exact ids: an entry spelt differently from the staff member's id (a capital, a space, an "
  "invisible character, another spelling: 'MS2' for ms2) silently fails to exclude that person, and a misspelt roster entry silently "
  "fails to include one; the office must keep these lists in canonical ids, and KEY cannot detect a misspelling. An absent conflict list is an empty one on every op. The symptom escalation (MS04) keeps only that the "
  "clinician was alerted, and the 990 call (MS05) a count and the call times: who escalated or called is on the event in the log when the "
  "event names a person, and neither is refused when it names nobody (r4). The engine checks a role only when a person is named: a "
  "named person who is not a secretary (a physician, a patient) is still refused on MS04 and MS05 and calls 990 directly. "
  "Like the 990 call (MS05), MS04 is never refused for absence: a "
  "secretary recorded absent (contact.absentStaff) who is in fact there and hears symptoms must still pass them to the clinician on duty "
  "(absent-actor probe on MS04 waived on this ground). A test order signed by the patient, the requester, the proxy or a "
  "conflicted person is refused even when that person is on the physician roster (MS08). A contact that can never open (its set-up is "
  "refused by MS01) or whose caller left is closed as NOT_OPENED by the privacy officer or deputy (MS32), so no contact is left with no way "
  "to end; KEY cannot check that the set-up really was refused or the caller really left, so a valid contact closed this way is asked again "
  "in a new contact (nothing is released, results are still routed and revocations still recorded after it). When the office's set-up "
  "names neither a privacy officer nor a deputy, any person in the privacy-officer role may close it this way (r4); a set-up that names an "
  "officer in a malformed way (a number, a list) leaves MS32 to whoever matches it, which may be nobody. "
  "r4: a patient who is a relative of the privacy officer can open any contact; that officer can never decide the release (MS17, MS18), the "
  "deputy decides at once instead of after the window, and when both are conflicted the release ends by notice (MS20 NOT_DECIDED_IN_TIME). "
  "r4: once the owner is recorded absent (MS27), a present colleague on the roster, the reporter included, may send the release the "
  "privacy officer already approved (MS19, same recipient, scope and authorisation checks, never the approver, patient, requester, proxy "
  "or conflicted staff), so an office of two can complete it; a false absence report can therefore change who sends an approved release "
  "but not what is sent or to whom. A contact still cannot close while an approved release is unsent (MS30). "
  "r4: the physician who signs a chart entry, an amendment or a letter (MS12, MS13, MS26) is named on the event (signedBy), must be the "
  "signer, on the office's physician roster and not the patient, requester, proxy or on the conflict list; the signature is bound to the "
  "patient and the chart's current revision (one signature files one entry), not to the entry's text or reference, which KEY does not hold. "
  "r8 (LC-D48 class sweep): every signature of the record (MS10 intake form, MS12, MS13, MS26) is bound to the patient, to this contact "
  "(contact.ref) and to the record's revision; the revision is required at MS01 (a number from 0; r9: at most 1,000,000,000, so every +1 raises it exactly), so no binding is ever empty. "
  "contact.ref comes from the contact log and is checked at MS01 like the other set-up ids (first character) and against "
  "record.contactRefs by exact id: a set-up that drops a reference from record.contactRefs, or reissues an earlier contact's reference "
  "with padding, is not detected (the record's lists are trusted as given, KL-MS-2, KL-MS-3). "
  "r5 (replaces the r4 routing rule): a result is routed by MS11 only when KEY names its ordering clinician as a canonical id equal to "
  "the result's orderer, on the office's physician roster and not the patient, requester, proxy or on the conflict list. MS31 routes "
  "every result of this patient that is not yet marked routed to the clinician on duty, in every status and whatever the orderer value "
  "or the shape of the rosters, so no orderer value (none, blank, padded, capitalised, invisible, outside the roster, patient-side) can "
  "leave a result routed to nobody or unrouted (OPUS4-MS-AC03-08/09). KEY may also use MS31 for a result MS11 could have routed; the "
  "clinician on duty then passes it on. Once a result is marked routed, MS31 is refused. "
  "r6 (round-2 minors, declared): (a) the clinician alert (MS04) is kept on the contact; when the contact value itself is not an object "
  "(a malformed set-up, which MS01 refuses, so such a contact never opens) the engine refuses MS04 (PARAM) and the secretary passes the "
  "symptoms on outside KEY; the 990 call (MS05) still goes through (the engine restarts an emergency op's own malformed state). (b) single "
  "values from the clinical system (order.signedBy, result.orderingClinician) must be canonical lowercase ids: a value with capitals, "
  "spaces or other characters ('P1', 'Dr-Ali') passes the first-character check but can never equal the id the secretary or KEY names, "
  "so MS08 booking stays refused (and MS11 falls to MS31) until the clinical system is corrected (fail closed). (c) r6 set-up lists "
  "office.treatmentProviders, record.claimedVisits and record.billedVisits are typed at MS01 like the other lists; r7: so are "
  "record.paperworkDeclines and record.paperworkLifts (KL-MS-2).")},
 {"id": "KL-MS-7", "severity": "minor", "description": (
  "MS15 (signing a release authorisation) and MS16 (revoking one) are the patient's own acts on the patient's own record: the actor must "
  "be this contact's patient or the verified proxy who asked (SIDE guard), so the D11_SELF_DEALING lint (actor not the subject) cannot "
  "apply as written. Signing (MS15) keeps the conflict-list check, which treats an absent list as empty and so sits under an OR the lint "
  "does not see: a proxy, or a patient who is staff, on the patient's conflict list cannot sign a fresh authorisation. r4: the protective "
  "acts (MS16 revocation, MS29 withdrawal, MS09 opt-out) carry no conflict-list check at all, so no shape or content of "
  "patient.conflictedStaff (a number, true, text, the patient's own staff id) can refuse them "
  "(lint waived for MS15 and MS16 on this ground).")},
 {"id": "KL-MS-4", "severity": "minor", "description": (
  "Sending correspondence or a claim that carries health information for treatment or payment (MS21, MS26) does not ask for the patient's "
  "authorisation; that this is lawful is the LAW boundary of KL-MS-LAW-1. r6 (OPUS5-MS-LEG-01/02): exactly what MS25/MS26 let through: "
  "a letter, referral or report signed by a rostered physician who is not on the patient's side, addressed either to a treatment "
  "provider on the office's set-up list office.treatmentProviders (treatment; a list of text names kept by the privacy officer, typed "
  "at MS01, matched exactly) or to the patient's insurer on file (payment), and never to a recipient on record.declinedRecipients "
  "(checked when drafted and again when sent). A letter to anyone else (a lawyer, an employer, a registry recipient who is not a "
  "treatment provider, the patient's own copy) is a records release and goes through MS14-MS19 with the patient's authorisation and "
  "the privacy officer's approval. KEY does not read the letter: whether its content is limited to what treatment or payment needs is "
  "the physician's signed judgement (KL-MS-LAW-3), and whether a provider on the treatment list really treats this patient is the "
  "office's set-up, trusted as given; one organisation must carry the same id on the treatment list and on the recipient registry "
  "(r7, OPUS6-MS-N2, KL-MS-2). r7 (SON6-MS-22): letters are repeatable, one at a time: the next letter is drafted only once the last "
  "is sent; each has a letter reference new to the contact (contact.letters) and each sent letter is kept (contact.lettersSent); the "
  "physician's signature is bound to that letter's reference and addressee; r8 (LC-D48, OPUS7-MS-LET-01/02, replaces 'so it cannot send "
  "another letter', which was false across contacts and patients because letter references are unique only within a contact): the "
  "signature is also bound to the patient, to this contact (contact.ref, the contact log's reference, which MS01 requires to be new to "
  "the patient's record, record.contactRefs, and appends) and to the record's revision (required at MS01), so it sends neither another "
  "patient's letter, nor a letter of an earlier or later contact under the same reference, nor another letter of this contact; MS26 names the secure "
  "channel (secure e-mail, secure fax or registered mail). A drafted letter that can no longer be sent (its addressee declined) stays "
  "pending and no further letter is drafted in that contact (a new contact).")},
 {"id": "KL-MS-8", "severity": "minor", "description": (
  "r5 (engine kwm-engine-v2.16, D15; LC-D36 round 1): every param is typed. Ids compared with people or lists (the order signer MS08, the "
  "orderer MS11, entryRef, amendRef and signedBy MS12/MS13/MS26, the receipt MS23, the purchase order MS24, the letter reference MS25, the "
  "hand-over target MS28) are canonical lowercase ids (an entry reference may not reuse an amendment's id, nor an amendment "
  "reference an entry's), so a padded, capitalised or invisible variant ('e-1 ', 'E-1', 'e-1' + U+200B) is "
  "refused before any guard and can never pass a once-only check beside the original; r6: the visit id of MS10, MS21 and MS22 likewise. Free text (dob, mrn, slot, recipient, payer, "
  "addressee) is text: it needs a visible letter or digit and refuses padding and invisible characters. Not checked: whether a text says "
  "something meaningful (a slot of 'x' is accepted) or whether two different canonical ids name the same thing. Values from the set-up are "
  "checked only on their first character: an insurer on file with trailing padding or an invisible character after its first letter is "
  "accepted at set-up but can never receive a claim, because the payer the secretary names (text, no padding or invisible characters) must "
  "equal it; the claim then waits for the set-up to be corrected. r5 (OPUS4-MS-AC04-01): claims, bills and receipts (MS21, MS22, MS23) "
  "need the contact's identity verified (MS02); until then a bill or receipt waits. r7: the amount due of MS22 is a number from 0.01 "
  "and must equal the patient's share exactly (KL-MS-3); the channel of MS26 is an enum.")},
 {"id": "KL-MS-9", "severity": "minor", "description": (
  "Not modelled in this core version (declared, r5, sonnet LC-D36 round 1): the retention, archiving and destruction of chart entries, "
  "transcriptions, intake forms and correspondence, and an accounting of disclosures to the patient. Every release, routing and chart "
  "entry is on the event log; the office's records system keeps the record itself. Retention periods in Trinidad and Tobago are not "
  "confirmed here (T&T note).")},
]
MS["negatives"] = []  # filled below
MS["software"] = []

# =====================================================================================================================
# 29-2072.00 Medical Records Specialists
# =====================================================================================================================
C2 = "case"
MR_T = {"verify": ["22887", "22886"], "proxy": ["22887", "22886"], "release": ["22887", "22886"], "send": ["22887", "22884"], "case": ["22882"], "close": ["22882", "22878"]}
mr_ops, mr_g, mr_p, mr_r, mr_b, H2 = shared(C2, "MR", "medical records specialist", "office.specialists", MR_T,
                                           {"case": "records case", "boss": "privacy officer",
                                            "channels": "no further release request or release (MR14, MR19) and no retrieval for that clinician (MR12), care team included",
                                            "close_note": "; r8 (OPUS7-MR-REV-02): a case whose record was coded closes only with coding that covers the record's current revision (recoded after any later document, amendment or addendum)",
                                            "close_extra": ["amend.status! OR amend.status in ACCEPTED|DENIED|REFUSED",
                                                            "coding! OR coding.revision=@record.revision"]}, "MR32")  # r8 (OPUS7-MR-REV-02)
OPEN2, LIVE2, NOT_SUBJ2, OWNER2, PB2, RB2, SIDE2 = H2["OPEN"], H2["LIVE"], H2["NOT_SUBJ"], H2["OWNER"], H2["PB"], H2["RB"], H2["SIDE"]
LIVE_ANY2 = H2["LIVE_ANY"]
MR_CARRIED = ["release", "amend", "coding", "access", "appt", "case.reviewComplete", "case.queryOpen", "case.forms", "case.handovers",
              "case.docSinceReview", "case.reviewedBy"]  # r7: a review is never carried in from an earlier case
CLOSE_WHO2 = [f"$actor=@{C2}.assignedTo OR {C2}.assignedTo in @{C2}.absentStaff", f"$actor nin @{C2}.absentStaff", "$actor in @office.specialists"]
DECIDER_A = decider(C2, "amend.requestedAt")
mr_ops = [
 ("MR01", ["22885", "22878"], "medical records specialist", "capture",
  "records case opened for one patient's record: what is asked (documents to file, a release, an amendment, a clinician's access) and who asks (the patient or the named personal representative)",
  ["case.status=NEW"], OPEN_POSTS(C2) + ["case.kind:=$kind", "case.capturedDocs:=[]", "case.unindexed:=0", "record.caseRefs<<@case.ref"],
  "a specialist on the roster who is not the patient, requester, proxy or on the patient's conflict list; set-up typed and bounded; no workflow state carried in; r8: the case log's reference (case.ref) is new to the patient's record (record.caseRefs, appended) and the record's revision is set (a number from 0; r9: at most 1,000,000,000, so every +1 is exact)",
  "case log", "MSMM", None),
 ("MR10", ["22891", "22885", "22893"], "medical records specialist", "capture",
  "paper document (admission, discharge, report, form) scanned into this patient's electronic record once two identifiers on it match; appended, never replacing; r7: a transcription is filed only by MR33 with the practitioner's signature; every new document makes the record's review stale (coding needs a review after it) and must be indexed in this case before the record is reviewed; r8: a document captured after coding makes the coding stale too (recoded before the case closes)",
  [OPEN2], ["record.documents<<$docRef", "record.revision+=1", "case.capturedDocs<<$docRef", "case.unindexed+=1", "case.docSinceReview:=true"],
  "case owner, never the patient or conflicted staff; patient id and date of birth on the document match; a new document reference each time", "capture log", "SSMM", None),
 ("MR33", ["22893", "22878"], "medical records specialist", "capture",
  "medical report transcribed from a practitioner's dictation and filed in this patient's electronic record as a new document only once the dictating practitioner authenticates (signs) the transcription (r7, SON6-MR-09, as MS12 for the secretary); appended, never replacing; like any new document it makes the review stale and must be indexed in this case",
  [OPEN2], ["record.documents<<$docRef", "record.revision+=1", "case.capturedDocs<<$docRef", "case.unindexed+=1", "case.docSinceReview:=true"],
  "case owner, never the patient or conflicted staff; a new document reference; signed by the dictating practitioner named on the event (signedBy), who is the attending clinician or on the patient's care team and is not the patient, the requester, the proxy or on the patient's conflict list; the signature is bound to the patient and the record's revision (r8: and to this case, case.ref; the revision is required at MR01)",
  "signed transcription", "MSMM", ["practitioner_signature"]),
 ("MR11", ["22880", "22882", "22878"], "medical records specialist", "classify",
  "document indexed and its data (demographics, history, diagnostic procedures, treatment) entered into the index and storage system",
  [OPEN2], ["record.indexed<<$docRef", "case.unindexed+=-1"], "case owner; only a document captured in this case (r7: MR10 or MR33 of this case; earlier documents are indexed in their own case); once per document", "index entry", "SSMM", None),
 ("MR04", ["22890"], "medical records specialist", "review", "record reviewed for completeness, accuracy and compliance with documentation rules",
  [OPEN2], ["case.reviewComplete:=$complete", "case.reviewedBy:=$actor", "case.docSinceReview:=false"],
  "case owner, never the patient or conflicted staff; r7 (SON6-MR-08): only once every document captured in this case (MR10, MR33) has been indexed by MR11 in this case (case.unindexed 0) and the record has an index; a review is never carried in from an earlier case; repeated only after a new document (or an accepted amendment) made the last review stale",
  "review result", "SSMM", None),
 ("MR05", ["22888"], "medical records specialist", "request",
  "non-leading query sent to the attending clinician about missing, conflicting or unclear documentation or codes",
  [OPEN2, "case.reviewComplete=false"], ["case.queryOpen:=true"], "case owner; only to the attending clinician, whom the specialist names as a canonical id equal to the record's attending clinician (r5: a blank, padded or invisible attending clinician can never be sent a query); one query at a time", "query", "SSMM", None),
 ("MR06", ["22888", "22878"], "medical records specialist", "update",
  "clinician's reply added to the record as an addendum the attending clinician signs (the original entry is kept unchanged); the attending clinician is not the patient, the requester, the proxy or on the patient's conflict list",
  [OPEN2, "case.queryOpen=true"], ["record.amendments<<$addendumRef", "record.revision+=1", "case.queryOpen:=false", "case.reviewComplete:=true"],
  "case owner, never the patient or conflicted staff; signed by the attending clinician; r8 (OPUS7-MR-SIG-03): the signature is bound to the patient, this case (case.ref) and the record's revision", "addendum", "MSMM", ["clinician_signature"]),
 ("MR07", ["22881", "22877", "22879"], "medical records specialist", "classify",
  "diagnoses and procedures coded and the diagnosis-related group assigned with the office's current code set (classification manuals consulted) by a specialist who holds a coding credential",
  [OPEN2, "case.reviewComplete=true"], ["coding.codes:=$codes", "coding.drg:=$drg", "coding.codeSet:=$codeSet", "coding.coder:=$actor",
                                          "coding.revision:=@record.revision", "coding.log<<$codes"],
  "a present specialist on the roster who holds the coding credential (r5, SNT-MR-22), never the patient or conflicted staff; after a complete review that covers every document of the record (r7, SON6-MR-07: no document captured or amendment accepted since the review, every capture of this case indexed, no clinician query open); the current code set only; codes and DRG are visible text; r8 (OPUS7-MR-REV-02): the coding records the record revision it covers (coding.revision); a later capture, accepted amendment or addendum makes it stale, and it is coded again (every coding kept on coding.log) only when stale, after the new document is indexed and the record reviewed again", "coding record", "SSMM", None),
 ("MR08", ["22884"], "medical records specialist", "transform",
  "business or government form (insurance, disability, registration) prepared from the record; any copy leaving the office goes through the release steps",
  [OPEN2], ["case.forms<<$formRef"], "case owner, never the patient or conflicted staff; each form reference once", "form", "SSMM", None),
 ("MR09", ["22892"], "medical records specialist", "schedule", "appointment booked for the verified patient",
  [OPEN2], ["appt.status:=BOOKED", "appt.slot:=$slot", "appt.patientId:=@case.patientId"], "case owner; identity verified", "booking", "SSMM", None),
 ("MR12", ["22889", "22886"], "medical records specialist", "retrieve",
  "record retrieved for a physician, technician or other clinician: only for a member of the patient's care team, or for a clinician that an authorisation in force names; only the scope covered; every access logged",
  [OPEN2], ["access.log<<$requestRef", "access.lastClinician:=$clinician"],
  "case owner, never the patient or conflicted staff; never for the patient or a conflicted clinician; a revoked or expired authorisation never opens access",
  "access log", "SSMM", None),
 ("MR13", ["22886"], "medical records specialist", "notify",
  "suspected privacy or security incident (records seen, sent or left where they should not be) reported at once to the privacy officer; any specialist, at any time while the case is not closed, as often as needed; the case keeps only that an incident was reported (who reported, when known, is on the event in the log), so no seeded counter or log and no missing name can refuse it",
  [LIVE_ANY2], ["case.incidentReported:=true"], "any specialist; nothing else is checked (no roster, assignment or approval)",
  "incident report", "MSME", None),
 ("MR21", ["22890", "22878"], "medical records specialist", "capture",
  "patient's request to amend an entry logged (the entry asked to be changed and the change asked for)",
  [OPEN2], ["amend.status:=REQUESTED", "amend.ref:=$amendRef", "amend.entry:=$entryRef", "amend.requestedAt:=$now"],
  "case owner, never the patient, requester, proxy or conflicted staff; identity verified; an entry whose amendment was denied before is refused (no resubmission to another decider); the amendment reference is a new canonical id that is no entry or document of the record (r5, SNT-MR-29)",
  "amendment request", "MSMM", None),
 ("MR22", ["22890", "22878"], "privacy officer", "approve",
  "amendment accepted after the author clinician agrees; added as an amendment linked to the original entry, which stays in the history; the agreeing clinician is not the patient, the requester, the proxy or on the patient's conflict list",
  [OPEN2, "amend.status=REQUESTED"], ["amend.status:=ACCEPTED", "amend.decidedBy:=$actor", "record.amendments<<@amend.ref", "record.revision+=1", "case.docSinceReview:=true"],
  "the privacy officer, or the deputy after the decision window; never the patient, requester, proxy or conflicted staff; the author clinician signs agreement; r8 (OPUS7-MR-SIG-02): the agreement is bound to the patient, this case (case.ref), the record's revision and the amendment and its entry",
  "amendment decision", "SSMM", ["author_agreement"]),
 ("MR23", ["22890"], "privacy officer", "reject",
  "amendment denied with written reasons; the entry is remembered as denied so the same change cannot be asked again and taken to another decider; the patient may file a statement of disagreement",
  [OPEN2, "amend.status=REQUESTED"], ["amend.status:=DENIED", "amend.denyReason:=$reason", "amend.decidedBy:=$actor", "record.amendDeclinedEntries<<@amend.entry"],
  "the privacy officer, or the deputy after the decision window; never the patient, requester, proxy or conflicted staff", "amendment decision", "SSMM", None),
 ("MR24", ["22878"], "patient or personal representative", "capture",
  "patient's statement of disagreement with a denied amendment filed with the record (appended)",
  [OPEN2, "amend.status=DENIED"], ["record.disagreements<<$statementRef", "amend.disagreementFiled:=true"], "the patient, or the verified proxy who asked",
  "statement of disagreement", "MMMM", None),
 ("MR25", ["22890"], "medical records specialist", "notify",
  "amendment request closed without a decision, with a notice to the requester, when it was not decided within the office's window",
  [OPEN2, "amend.status=REQUESTED"], ["amend.status:=REFUSED", "amend.refusalReason:=$reason"],
  "case owner, or any present colleague on the roster once the owner is recorded absent; only after the window", "notice to requester", "SSMM", None),
 ("MR31", ["22882"], "privacy officer", "update",
  "records case that was never opened closed as not opened, when its set-up is refused at opening or the requester left without it being opened, so no case is left with no way to end; the request is made again in a new case",
  [f"{C2}.status=NEW"], [f"{C2}.status:=CLOSED", f"{C2}.outcome:=NOT_OPENED", f"{C2}.closedBy:=$actor", f"{C2}.closeReason:=$reason"],
  "the privacy officer or the deputy (any privacy officer when the office's set-up names neither), never the patient, requester, proxy or conflicted staff; only a case still NEW; revocations are still recorded after it (MR16)",
  "closure note", "SSMM", None),
] + mr_ops
mr_g.update({
 "MR01": open_guards(C2, "office.specialists", MR_CARRIED, "record.caseRefs") + [TEXT("office.currentCodeSet"), IDLIST("record.careTeam"), IDLIST("record.documents"),
                                                              IDLIST("record.clinicalEntries"), IDLIST("record.indexed"),
                                                              IDLIST("record.amendDeclinedEntries"), IDLIST("record.disagreements")],
 "MR10": OWNER2 + NOT_SUBJ2 + ["$patientId=@case.patientId", "$dob=@patient.dob", "record.documents! OR $docRef nin @record.documents", PB2, RB2],
 "MR33": OWNER2 + NOT_SUBJ2 + ["record.documents! OR $docRef nin @record.documents", "record.clinicalEntries! OR $docRef nin @record.clinicalEntries",
                              "$signedBy=@record.attendingClinician OR $signedBy in @record.careTeam", "$signedBy!=@case.patientId", "$signedBy!=@case.requesterId",
                              "$signedBy!=@case.proxyId", CONF("$signedBy"), PB2, RB2],
 "MR11": OWNER2 + NOT_SUBJ2 + ["$docRef in @record.documents", "$docRef in @case.capturedDocs", "record.indexed! OR $docRef nin @record.indexed", RB2],
 "MR04": OWNER2 + NOT_SUBJ2 + ["record.indexed?", "case.unindexed=0", "case.reviewedBy! OR case.docSinceReview=true", RB2],
 "MR05": OWNER2 + NOT_SUBJ2 + ["case.queryOpen! OR case.queryOpen=false", TEXT("record.attendingClinician"), "$clinician=@record.attendingClinician", RB2],
 "MR06": OWNER2 + NOT_SUBJ2 + ["record.attendingClinician!=@case.patientId", "record.attendingClinician!=@case.requesterId", "record.attendingClinician!=@case.proxyId", CONF("record.attendingClinician"), TEXT("record.attendingClinician"), "record.amendments! OR $addendumRef nin @record.amendments",
                              "record.clinicalEntries! OR $addendumRef nin @record.clinicalEntries", "record.documents! OR $addendumRef nin @record.documents", RB2],
 "MR07": ["$actor in @office.specialists", "$actor nin @case.absentStaff"] + NOT_SUBJ2 + ["case.reviewedBy?", "case.docSinceReview=false", "case.unindexed=0",
                                                                                     "case.queryOpen! OR case.queryOpen=false", "$codeSet=@office.currentCodeSet", RB2,
                                                                                     "coding! OR coding.revision!=@record.revision"],  # r8: recode only when stale
 "MR08": OWNER2 + NOT_SUBJ2 + ["case.forms! OR $formRef nin @case.forms", RB2],
 "MR09": OWNER2 + NOT_SUBJ2 + ["case.identityVerified=true", PB2],
 "MR12": OWNER2 + NOT_SUBJ2 + ["$clinician!=@case.patientId", "$clinician!=$actor", CONF("$clinician"), "access.log! OR $requestRef nin @access.log",
                              DECL_OK("$clinician"), PAPER_OK("$clinician"),
                              "$clinician in @record.careTeam OR release.status! OR release.status!=DECLINED",
                              "$clinician in @record.careTeam OR consent.status=ACTIVE AND consent.recipient=$clinician AND $now<=@consent.expiresAt AND $scope=@consent.scope",
                              RB2],
 "MR13": ["case.incidentReported! OR case.incidentReported?"],
 "MR21": OWNER2 + NOT_SUBJ2 + ["case.identityVerified=true", f"{C2}.requesterId=@{C2}.patientId OR {C2}.proxyVerified=true", "$entryRef in @record.clinicalEntries",
                              "record.amendDeclinedEntries! OR $entryRef nin @record.amendDeclinedEntries", "record.amendments! OR $amendRef nin @record.amendments",
                              "$amendRef nin @record.clinicalEntries", "record.documents! OR $amendRef nin @record.documents", RB2],
 "MR22": [DECIDER_A] + NOT_SUBJ2 + [TEXT("record.attendingClinician"), "record.attendingClinician!=@case.patientId", "record.attendingClinician!=@case.requesterId", "record.attendingClinician!=@case.proxyId", CONF("record.attendingClinician"), "record.amendDeclinedEntries! OR amend.entry nin @record.amendDeclinedEntries", "record.amendments! OR amend.ref nin @record.amendments", RB2],
 "MR23": [DECIDER_A] + NOT_SUBJ2 + [RB2],
 "MR24": [SIDE2, CONF(), RB2],
 "MR25": CLOSE_WHO2 + NOT_SUBJ2 + ["$now>=@amend.requestedAt+@office.decisionWindowMinutes", RB2],
 "MR31": ["$actor=@office.privacyOfficer OR $actor=@office.deputyPrivacyOfficer OR office.privacyOfficer! AND office.deputyPrivacyOfficer!"] + NOT_SUBJ2,
})
mr_p.update({
 "MR01": {"kind": "enum DOCUMENTS|RELEASE|AMENDMENT|INTERNAL_ACCESS"},
 "MR10": {"docRef": "id", "docType": "enum ADMISSION|DISCHARGE|REPORT|FORM", "patientId": "text", "dob": "text"},  # r7: TRANSCRIPTION is MR33
 "MR33": {"docRef": "id", "signedBy": "id"},
 "MR11": {"docRef": "id"}, "MR04": {"complete": "bool"}, "MR05": {"clinician": "id"}, "MR06": {"addendumRef": "id"},
 "MR07": {"codes": "text", "drg": "text", "codeSet": "enum ICD-10-CM-2027|ICD-10-CM-2026"},
 "MR08": {"formRef": "id", "formType": "enum INSURANCE|DISABILITY|REGISTRATION"}, "MR09": {"slot": "text"},
 "MR12": {"clinician": "id", "scope": "enum SUMMARY|LABS|IMAGING|VISIT_NOTES|FULL", "requestRef": "id"},
 "MR21": {"amendRef": "id", "entryRef": "id"}, "MR23": {"reason": "enum ACCURATE_AND_COMPLETE|NOT_CREATED_HERE|NOT_PART_OF_RECORD"},
 "MR24": {"statementRef": "id"}, "MR25": {"reason": "enum NOT_DECIDED_IN_TIME"}, "MR31": {"reason": "enum SETUP_REFUSED|REQUESTER_LEFT"},
})
mr_r.update({"MR05": "@record.attendingClinician", "MR13": ["privacy officer"], "MR25": "@case.requesterId"})
mr_b.update({"MR22": "5:amend", "MR23": "5:deny amendment", "MR25": "5:refuse with notice"})

MR_INIT = {
 "case": {"status": "NEW", "patientId": "P-300", "requesterId": "P-300", "proxyId": "NONE", "ref": "cs-1"},  # r8: the case log's reference
 "patient": {"id": "P-300", "dob": "1955-11-20", "mrn": "MRN-300", "conflictedStaff": ["mr9"]},
 "record": {"patientId": "P-300", "documents": ["d-0"], "clinicalEntries": ["d-0"], "attendingClinician": "p1", "careTeam": ["p1", "t1"], "revision": 0},
 "office": {"specialists": ["mr1", "mr2", "mr3"], "privacyOfficer": "po1", "deputyPrivacyOfficer": "po2", "decisionWindowMinutes": 60,
            "currentCodeSet": "ICD-10-CM-2027", "recipientRegistry": ["Insurer-B", "c7", "Lawyer-X"]},
}
mri = lambda **kw: nested(MR_INIT, kw)
RREC, RSC = "Insurer-B", "VISIT_NOTES"
RO = lambda kind, by="mr1": E("MR01", {"kind": kind}, by=by)
RVER = lambda by="mr1": E("MR02", {"dob": "1955-11-20", "mrn": "MRN-300"}, by=by)
RPROXV = lambda by="mr1": E("MR03", {"docType": "GUARDIANSHIP_ORDER"}, by=by)
RREQ = lambda at, by="mr1", rec=RREC, sc=RSC: E("MR14", {"recipient": rec, "scope": sc}, by=by, at=at)
RCONS = lambda at, by="P-300", rec=RREC, sc=RSC, exp=100000: E("MR15", {"recipient": rec, "scope": sc, "expiresAt": exp}, by=by, at=at)
RREVOKE = lambda by="P-300", at=None: E("MR16", None, by=by, at=at)
RAPP = lambda at, by="po1": E("MR17", None, by=by, at=at)
RDECL = lambda at, by="po1": E("MR18", {"reason": "NOT_MINIMUM_NECESSARY"}, by=by, at=at)
RPDECL = lambda at, by="po1", reason="NO_VALID_AUTHORISATION": E("MR32", {"reason": reason}, by=by, at=at)  # r7 (LC-D45b)
TRANS = lambda ref="d-2", sig="p1": E("MR33", {"docRef": ref, "signedBy": sig}, att=["practitioner_signature"], by="mr1")  # r7 (SON6-MR-09)
RSEND = lambda at, by="mr1", rec=RREC, sc=RSC: E("MR19", {"recipient": rec, "scope": sc, "channel": "SECURE_FAX"}, by=by, at=at)
RREFUSE = lambda reason, at, by="mr1", to="P-300": E("MR20", {"reason": reason}, msg=(to, "release not sent: " + reason), by=by, at=at)
RABS = lambda by="mr2": E("MR27", msg=("privacy officer", "records case owner absent"), by=by)
RHAND = lambda to, by="mr1": E("MR28", {"to": to}, by=by)
RWD = lambda by="P-300": E("MR29", by=by)
RCL = lambda by="mr1", to="P-300": E("MR30", msg=(to, "records case outcome"), by=by)
SCAN = lambda ref="d-1", by="mr1": E("MR10", {"docRef": ref, "docType": "DISCHARGE", "patientId": "P-300", "dob": "1955-11-20"}, by=by)
INDEX = lambda ref="d-1", by="mr1": E("MR11", {"docRef": ref}, by=by)
REVIEW = lambda c: E("MR04", {"complete": c}, by="mr1")
QUERY = E("MR05", {"clinician": "p1"}, msg=("p1", "documentation query"), by="mr1")
ADDEN = E("MR06", {"addendumRef": "ad-1"}, att=["clinician_signature"], by="mr1")
CODE = lambda cs="ICD-10-CM-2027", by="mr2": E("MR07", {"codes": "I10;E11.9", "drg": "DRG-683", "codeSet": cs}, by=by)  # r5: mr2 holds the coding credential
FORM = E("MR08", {"formRef": "f-1", "formType": "INSURANCE"}, by="mr1")
SCHED = E("MR09", {"slot": "Thu 10:00"}, by="mr1")
RETR = lambda clin="p1", at=None, scope="SUMMARY", ref="ar-1": E("MR12", {"clinician": clin, "scope": scope, "requestRef": ref}, by="mr1", at=at)
INC = lambda by="mr1": E("MR13", msg=("privacy officer", "record left on a shared printer"), by=by)
AMREQ = lambda at, entry="d-0": E("MR21", {"amendRef": "am-1", "entryRef": entry}, by="mr1", at=at)
ACC = lambda at, by="po1": E("MR22", att=["author_agreement"], by=by, at=at)
DENY = lambda at, by="po1": E("MR23", {"reason": "ACCURATE_AND_COMPLETE"}, by=by, at=at)
DISAG = lambda by="P-300": E("MR24", {"statementRef": "sd-1"}, by=by)
AMREF = lambda at, by="mr1": E("MR25", {"reason": "NOT_DECIDED_IN_TIME"}, msg=("P-300", "amendment request not decided"), by=by, at=at)
RCLOSED = {"case.status": "CLOSED"}
RPROXY_INIT = mri(case__requesterId="R-400", case__proxyId="R-400")

mr_sc = [
 ("R1-documents-captured-indexed-reviewed-coded", None, None, mri(),
  [RO("DOCUMENTS"), RVER(), SCAN(), INDEX(), REVIEW(True), CODE(), FORM, SCHED, RCL()],
  [(2, {"record.documents": ["d-0", "d-1"], "record.revision": 1}), (5, {"coding.drg": "DRG-683", "coding.coder": "mr2"})],
  dict(RCLOSED, **{"appt.status": "BOOKED", "case.forms": ["f-1"]}), [("P-300", "records case outcome")]),
 ("R2-incomplete-record-queried-addendum-then-coded", None, None, mri(),
  [RO("DOCUMENTS"), SCAN(), INDEX(), REVIEW(False), QUERY, ADDEN, CODE(), RCL()],
  [(4, {"case.queryOpen": True}), (5, {"record.amendments": ["ad-1"], "case.reviewComplete": True})], dict(RCLOSED, **{"coding.codeSet": "ICD-10-CM-2027"}),
  [("p1", "documentation query")]),
 ("R3-release-to-insurer-patient-requester", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2), RSEND(3), RCL()], [(4, {"release.status": "APPROVED"})],
  dict(RCLOSED, **{"release.status": "SENT", "release.sentScope": RSC}), [("P-300", "records case outcome")]),
 ("R4-release-asked-by-verified-guardian", None, None, RPROXY_INIT,
  [RO("RELEASE"), RVER(), RPROXV(), RREQ(0), RCONS(1, "R-400"), RAPP(2), RSEND(3), RCL(to="R-400")], [(2, {"case.proxyVerified": True})],
  dict(RCLOSED, **{"release.status": "SENT"}), [("R-400", "records case outcome")]),
 ("R5-release-declined-and-remembered", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RDECL(2), RCL()], [(4, {"record.declinedRecipients": [RREC]})], dict(RCLOSED, **{"release.status": "DECLINED"}), []),
 ("R6-authorisation-revoked-release-closed-with-notice", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2), RREVOKE(at=3), RREFUSE("AUTHORISATION_REVOKED", 4), RCL()], [(5, {"consent.status": "REVOKED"})],
  dict(RCLOSED, **{"release.status": "REFUSED"}), [("P-300", "release not sent: AUTHORISATION_REVOKED")]),
 ("R7-privacy-officer-silent-deputy-decides-after-window", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(61, "po2"), RSEND(62), RCL()], [(4, {"release.approvedBy": "po2"})], dict(RCLOSED, **{"release.status": "SENT"}), []),
 ("R8-no-decision-in-window-release-closed-with-notice", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RREFUSE("NOT_DECIDED_IN_TIME", 61), RCL()], [(4, {"release.status": "REFUSED"})], RCLOSED, []),
 ("R8b-authorisation-never-signed-closed-with-notice", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RREFUSE("NO_AUTHORISATION", 60), RCL()], [(3, {"release.refusalReason": "NO_AUTHORISATION"})], RCLOSED, []),
 ("R8c-authorisation-past-end-time-closed-with-notice", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1, exp=10), RAPP(2), RREFUSE("AUTHORISATION_EXPIRED", 11), RCL()], [(5, {"release.refusalReason": "AUTHORISATION_EXPIRED"})], RCLOSED, []),
 ("R9-care-team-access-and-privacy-incident-report", None, None, mri(),
  [RO("INTERNAL_ACCESS"), RETR(), INC(), INC("mr2"), RCL()], [(1, {"access.log": ["ar-1"], "access.lastClinician": "p1"})],
  dict(RCLOSED, **{"case.incidentReported": True}), [("privacy officer", "record left on a shared printer")]),
 ("R10-access-for-a-clinician-named-in-an-authorisation", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RAPP(2), RETR("c7", 3, "LABS"), RSEND(4, rec="c7", sc="LABS"), RCL()],
  [(5, {"access.lastClinician": "c7"})], dict(RCLOSED, **{"release.status": "SENT"}), []),
 ("R11-amendment-accepted-history-kept", None, None, mri(),
  [RO("AMENDMENT"), RVER(), AMREQ(0), ACC(1), RCL()], [(3, {"record.amendments": ["am-1"], "record.revision": 1})],
  dict(RCLOSED, **{"amend.status": "ACCEPTED", "record.documents": ["d-0"]}), []),
 ("R12-amendment-denied-remembered-statement-of-disagreement", None, None, mri(),
  [RO("AMENDMENT"), RVER(), AMREQ(0), DENY(1), DISAG(), RCL()], [(3, {"record.amendDeclinedEntries": ["d-0"]})],
  dict(RCLOSED, **{"record.disagreements": ["sd-1"]}), []),
 ("R13-amendment-not-decided-closed-with-notice", None, None, mri(),
  [RO("AMENDMENT"), RVER(), AMREQ(0), AMREF(61), RCL()], [(3, {"amend.status": "REFUSED"})], RCLOSED, [("P-300", "amendment request not decided")]),
 ("R14-request-withdrawn-by-the-requester", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RWD()], [(2, {"release.status": "REQUESTED"})], dict(RCLOSED, **{"case.outcome": "WITHDRAWN"}), []),
 ("R15-owner-absent-colleague-reports-another-takes-over", None, None, mri(),
  [RO("DOCUMENTS"), RABS("mr2"), RHAND("mr3", "mr2"), SCAN(by="mr3"), RCL("mr3")], [(2, {"case.assignedTo": "mr3", "case.absentStaff": ["mr1"]})],
  dict(RCLOSED, **{"case.closedBy": "mr3"}), [("privacy officer", "records case owner absent")]),
 ("R16-owner-hands-over-to-a-colleague", None, None, mri(),
  [RO("DOCUMENTS"), RHAND("mr2"), RCL("mr2")], [(1, {"case.assignedTo": "mr2"})], RCLOSED, []),
 ("R17-revocation-recorded-after-the-case-closed", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2), RSEND(3), RCL(), RREVOKE()], [(6, RCLOSED)], dict(RCLOSED, **{"consent.status": "REVOKED"}), []),
 ("R18-incident-reported-before-a-case-is-opened", None, None, mri(), [INC("mr2")], [(0, {"case.incidentReported": True})],
  {"case.status": "NEW", "case.incidentReported": True}, []),
 ("R19-owner-absent-colleague-closes-pending-amendment-with-notice", None, None, mri(),
  [RO("AMENDMENT"), RVER(), AMREQ(0), RABS("mr3"), AMREF(61, "mr3"), RCL("mr3")], [(3, {"case.absentStaff": ["mr1"]})], dict(RCLOSED, **{"case.closedBy": "mr3"}), []),
 ("R20-owner-absent-colleague-hands-to-mr2", None, None, mri(),
  [RO("DOCUMENTS"), RABS("mr3"), RHAND("mr2", "mr3"), RCL("mr2")], [(2, {"case.assignedTo": "mr2"})], RCLOSED, []),
]

MR = {"code": "29-2072.00", "pilotRoles": ["MD-R04 records and privacy operations"],
 "purpose": "Keep health records complete, coded, retrievable and secure: capture and index documents, review and query gaps, code records and assign DRGs, give access only to the care team or on an authorisation in force, release only on a valid authorisation, handle amendments without overwriting, and report privacy incidents at once.",
 "actors": ["Medical records specialist (case owner and colleagues on the roster)", "Patient or personal representative", "Privacy officer and deputy",
            "Attending clinician and care team", "Payers and agencies (recipients)"],
 "groups": [("G01", "Capture and indexing", ["22891", "22880", "22882", "22885", "22878", "22893"]),
            ("G02", "Coding and quality", ["22890", "22881", "22877", "22879", "22888"]),
            ("G03", "Access, release and security", ["22886", "22887", "22889", "22884"]), ("G04", "Scheduling support", ["22892"])],
 "journey": ["Receive documents or a request about one patient's record and open a records case",
             ("Find out what is asked", "what is asked?", ["documents", "release", "amendment", "internal access"]),
             "Scan, index and enter data; process forms; verify identity and any representative's authority",
             ("Review the record", "complete and consistent?", ["complete", "query clinician"]),
             "Code the record and assign the diagnosis-related group",
             ("Decide a release or an amendment", "authorised and in force, or amendment accepted?", ["release", "decline", "refuse with notice", "amend", "deny amendment"]),
             "Retrieve records for the care team and report privacy incidents at once",
             ("Close the case", "how does it end?", ["completed", "withdrawn"])],
 "ops": mr_ops, "guards": mr_g, "params": mr_p, "recipients": mr_r, "branch": mr_b,
 "decides": {"MR01": (1, "kind", {"DOCUMENTS": "documents", "RELEASE": "release", "AMENDMENT": "amendment", "INTERNAL_ACCESS": "internal access"}),
             "MR04": (3, "complete", {True: "complete", False: "query clinician"})},
 "repeatable": ["MR04", "MR07", "MR10", "MR33", "MR11", "MR08", "MR12", "MR13", "MR16", "MR27", "MR28"],  # r8: MR07 recodes a stale coding
 "requiresMessage": ["MR05", "MR13", "MR20", "MR25", "MR27", "MR30"],
 "attestRoles": {"clinician_signature": "physician", "author_agreement": "physician", "practitioner_signature": "physician"},
 "attestSigner": {"clinician_signature": "@record.attendingClinician", "author_agreement": "@record.attendingClinician", "practitioner_signature": "$param.signedBy"},
 # r8 (LC-D48, OPUS7-MR-SIG-02/03, class sweep): every signature of the record is bound to the patient, this case (case.ref, new to the
 # record at MR01) and the record's revision (required at MR01), plus, for an amendment agreement, the amendment and its entry
 "bind": {"MR06": ["record.patientId", "case.ref", "record.revision"], "MR22": ["record.patientId", "case.ref", "record.revision", "amend.ref", "amend.entry"],
          "MR33": ["record.patientId", "case.ref", "record.revision"]},
 "quals": {"MR07": ["coding credential"]},
 "people": {"mr1": ("medical records specialist", []), "mr2": ("medical records specialist", ["coding credential"]), "mr3": ("medical records specialist", []),
            "mr9": ("medical records specialist", []), "po1": ("privacy officer", []), "po2": ("privacy officer", []), "p1": ("physician", []),
            "P-300": ("patient or personal representative", []), "R-400": ("patient or personal representative", []),
            "300456": ("patient or personal representative", [])},
 "scenarios": mr_sc,
 "dutyStates": {"G01": ["RECEIVED", "CAPTURED", "INDEXED", "MISMATCH_REFUSED"], "G02": ["REVIEWED", "QUERY_OPEN", "ADDENDUM_SIGNED", "CODED"],
                "G03": ["REQUESTED", "AUTHORISED", "APPROVED", "RELEASED", "DECLINED", "NOTICE_SENT", "INCIDENT_REPORTED"], "G04": ["REQUESTED", "BOOKED", "CONFIRMED", "CANCELLED"]},
 "dataObjects": [("Records case", True, ["G01", "G03"], ["patientId", "requesterId", "proxyId", "assignedTo", "absentStaff", "kind", "status", "outcome"]),
                 ("Record", False, ["G01", "G02"], ["patientId", "documents", "indexed", "amendments", "revision", "careTeam", "declinedRecipients", "amendDeclinedEntries", "caseRefs"]),
                 ("Release authorisation", True, ["G03"], ["patientId", "recipient", "scope", "expiresAt", "signedBy", "status"]),
                 ("Coding record", True, ["G02"], ["codes", "drg", "codeSet", "coder", "revision", "log"]),
                 ("Access log", True, ["G03"], ["requestRef", "clinician", "scope", "time"])],
 "measures": [("record completeness", "records complete at first review / records reviewed", "higher"),
              ("access on a revoked or expired authorisation", "retrievals or releases made while the authorisation was revoked or past its end time (target 0)", "lower"),
              ("release decided in window", "requests decided within the office's window / requests", "higher"),
              ("incident reports refused", "privacy incident reports the system refused while a case was open (target 0)", "lower")],
 "boundaries": ["Clinicians author clinical content; the specialist queries, never edits meaning: replies and accepted amendments are appended and the original entry stays in the history.",
                "Access is only for the care team or a clinician named in an authorisation in force; releases need the patient's signed authorisation, the privacy officer's approval and verified identity; every access and release is logged.",
                "No specialist handles a case about themselves or a family member (patient.conflictedStaff, exact staff ids); a privacy incident is reported at once by any specialist."],
 "tt": ("OPEN_QUESTION", "Retention periods for health records and the disclosure rules that apply in Trinidad and Tobago (Data Protection Act 2011 provisions in force) are not confirmed here from primary text (D8)."),
}
MR_LAW = LAW_KLS("MR", "MR15, MR17, MR19, MR12")
MR_LAW[0] = dict(MR_LAW[0], description=MR_LAW[0]["description"] + (
  " r5 (explicit, OPUS4-MR-AC07-01): MR12 may give a clinician whom the patient's signed authorisation in force names the scope that "
  "authorisation covers while the release request is still REQUESTED, before the privacy officer decides: named-clinician access rests "
  "on the patient's authorisation, not on the privacy officer's release decision. A later decline on the merits (for example not the "
  "minimum necessary) comes after that access and only blocks further access by that clinician (record.declinedRecipients); whether such "
  "an authorisation lawfully permits access before the privacy officer's review is the LAW boundary of this KL."))
MR["knownLimitations"] = MR_LAW + [
 {"id": "KL-MR-1", "severity": "minor", "description": (
  "Absence is recorded only for the case owner (MR27, by a present colleague, sent to the privacy officer); a false report hands the case to "
  "someone else, the reporter is never the new owner (MR28). An absent privacy officer is covered by the deputy after the decision window "
  "(MR17, MR18, MR22, MR23) and, failing both, by closing the request with a notice (MR20, MR25). An absent attending clinician leaves a query "
  "unanswered or an amendment unaccepted, which never blocks closing the case.")},
 {"id": "KL-MR-2", "severity": "minor", "boundary": "LAW", "description": (
  "A revoked release authorisation blocks every release and every access that relies on it (MR17, MR19, MR12 for a clinician the "
  "authorisation names), but not MR12 access by a member of the patient's care team: access for the patient's own treatment does not rest on "
  "the release authorisation under HIPAA-like rules (consent-withdrawal probe on MR12 waived on this ground). Care-team membership (record.careTeam) comes from the clinical system and is trusted as given; KEY does not check that a care-team "
  "member's access is for treatment of this patient (MR12). A clinician who is a family member of the patient is refused by staff id, "
  "and the specialist who retrieves can never name herself as the clinician (r4). "
  "record.careTeam must be a list of ids when the case opens (MR01), so care-team membership is exact id equality, never a match on part of a "
  "name; the waiver covers exactly the ids on that list. r6 (sweep of OPUS5-MS-LEG-01/02): a clinician on record.declinedRecipients (a "
  "release to that clinician declined on its merits, in this or an earlier case) is refused MR12 even when on the care team: the privacy "
  "officer's decline is never worked around by another route; the other care-team members keep their access, and a care-team member "
  "wrongly declined has the decision changed outside KEY. r7 (LC-D45b): this holds for a merits decline (MR18); a clinician declined "
  "for a paperwork reason (MR32) is refused MR12, care team included, until a release to that clinician is approved on an "
  "authorisation in force (MR17, record.paperworkLifts; KL-MR-3).")},
 {"id": "KL-MR-3", "severity": "minor", "description": (
  "One release and one amendment request per case; a further request is a new case. Recipients are registry ids (office.recipientRegistry) "
  "and amendments name clinical-system entry ids (record.clinicalEntries, never minted by a specialist; a re-scan is a new document, not "
  "a new entry). Merits declines and denied amendments are remembered by those ids across cases (record.declinedRecipients, "
  "record.amendDeclinedEntries); a declined recipient is also refused named-clinician access (MR12, r6: care team included) and is "
  "checked again when an approved release is sent (MR19). The records specialist has no letter or claim op; MR08 forms leave the office "
  "only through the release steps; the documentation query (MR05) goes to the record's own attending clinician and the notices (MR20, "
  "MR25, MR30) to the requester, none of which is a release to a recipient. "
  "r7 (LC-D45b): a decline on the merits (MR18, NOT_COVERED or NOT_MINIMUM_NECESSARY) is permanent on every channel (MR14, MR17, "
  "MR19, MR12), lifted only outside KEY. A decline for a paperwork reason (MR32, NO_VALID_AUTHORISATION or NO_AUTHORISATION) goes on "
  "record.paperworkDeclines and blocks MR12 and MR19 for that recipient until a valid authorisation for it is recorded: the patient "
  "(or verified representative) signs a fresh authorisation after a new request (MR14, MR15; a paperwork decline does not block the "
  "request) and the privacy officer approves the release on it while in force (MR17, which appends the recipient to "
  "record.paperworkLifts, for this and every later case). Signing alone does not lift it, so named-clinician access before the "
  "decision (KL-MR-LAW-1) is not open to a paperwork-declined clinician; an expired, revoked or other recipient's authorisation lifts "
  "nothing; a lift entry never lifts a merits decline. Every paperwork decline clears record.paperworkLifts (the engine cannot remove "
  "one entry), so a lift never outlives a newer paperwork decline; fail closed, another recipient lifted earlier is blocked again until "
  "a release to it is approved again. Both lists are the record's memory across cases, typed at MR01 and trusted as given. r8 "
  "(OPUS7-MR-PW-01): the paperwork reason is the privacy officer's judgement; KEY refuses NO_AUTHORISATION (none signed) only while an "
  "authorisation in force naming this recipient and scope is on file, and NO_VALID_AUTHORISATION, with the same effect, stays open to "
  "the officer who judges that authorisation invalid (KL-MR-LAW-1). A paperwork decline (MR32) after the patient revoked the "
  "authorisation (MR16) is accepted: it only blocks the release (consent-withdrawal probe on MR32 waived on this ground).")},
 {"id": "KL-MR-4", "severity": "minor", "description": (
  "A revoked authorisation stays REVOKED until the patient (or verified representative) signs a fresh one (MR15); every revocation of any "
  "authorisation is accepted (MR16 is repeatable, in every status, before open and after close) and records who revoked last; the fresh "
  "authorisation replaces the old one in consent.*; the full authorisation and revocation history lives in the release log and the event "
  "log, not in a counter in this record (no counter shape can refuse a revocation). An authorisation value that is not an object (consent "
  "as text) is refused when the case opens (MR01); before opening it holds no authorisation to revoke, so MR16 cannot write over it. "
  "r7 (review_lint RL1): an authorisation may be carried into a case only as REVOKED (MR01), which only ever blocks.")},
 {"id": "KL-MR-6", "severity": "minor", "description": (
  "MR15 (signing a release authorisation) and MR16 (revoking one) are the patient's own acts on the patient's own record: the actor must "
  "be this case's patient or the verified proxy who asked, so the D11_SELF_DEALING lint (actor not the subject) cannot apply as written. "
  "Signing (MR15) and the statement of disagreement (MR24) keep the conflict-list check, which treats an absent list as empty and so sits "
  "under an OR the lint does not see: a proxy, or a patient who is staff, on the patient's conflict list cannot sign a fresh authorisation "
  "or file the statement. r4: the protective acts (MR16 revocation, MR29 withdrawal) carry no conflict-list check at all, so no shape or "
  "content of patient.conflictedStaff (a number, true, text, the patient's own staff id) can refuse them (lint waived for "
  "MR15 and MR16 on this ground).")},
 {"id": "KL-MR-5", "severity": "minor", "description": (
  "Set-up lists (office.specialists, office.recipientRegistry, patient.conflictedStaff, record.careTeam, record.documents, record.indexed, "
  "record.clinicalEntries, record.amendments, record.declinedRecipients, record.amendDeclinedEntries, record.disagreements) are checked "
  "at MR01 to be lists (the roster non-empty) whose first entry begins with an ASCII letter or digit (r5; the ids of the people on the "
  "case and the privacy officers likewise). The engine cannot check entries past the first: they are matched only by exact equality with "
  "typed actors and params typed id (canonical lowercase ids), so a blank, padded, capitalised or invisible entry matches no one. "
  "Conflict-list and care-team matching is on exact ids: an entry spelt differently from the person's id silently fails to exclude (or "
  "include) that person; the office must keep these lists in canonical ids, and KEY cannot detect a misspelling. r5: the attending "
  "clinician (record.attendingClinician, from the clinical system) must begin with a letter or digit for a query (MR05), an addendum "
  "(MR06) or an amendment agreement (MR22), and MR05 needs the specialist to name that clinician as a canonical id equal to it, so a "
  "blank, padded or invisible attending clinician is never sent a query (OPUS4-MR-AC03-01); such a case still closes (KL-MR-1). "
  "An absent conflict list is an empty one on every op. "
  "The privacy incident report (MR13) keeps only that an incident was reported; who reported is on the event in the log when the event "
  "names a person, and the report is not refused when it names nobody (r4); a named person who is not a specialist is still refused "
  "(the engine checks a role only when a person is named). MR13 is never refused "
  "for absence: a specialist recorded absent (case.absentStaff) who sees records exposed must still report it at once (absent-actor probe "
  "on MR13 waived on this ground). An attending clinician who "
  "is the patient, requester, proxy or conflicted cannot sign an addendum (MR06) or agree an amendment (MR22): the query stays unanswered "
  "or the amendment is decided by denial or notice, which never blocks closing the case. A case that can never open (its set-up is refused "
  "by MR01) or whose requester left is closed as NOT_OPENED by the privacy officer or deputy (MR31), so no case is left with no way to end; "
  "KEY cannot check that the set-up really was refused, so a valid case closed this way is asked again in a new case (nothing is released "
  "and revocations are still recorded after it). When the office's set-up names neither a privacy officer nor a deputy, any person in the "
  "privacy-officer role may close it this way (r4); a set-up that names an officer in a malformed way leaves MR31 to whoever matches it. "
  "r4: a patient who is a relative of the privacy officer can open any case; that officer can never decide the release or the amendment "
  "(MR17, MR18, MR22, MR23), the deputy decides at once instead of after the window, and when both are conflicted the request ends by "
  "notice (MR20, MR25). r4: once the owner is recorded absent (MR27), a present colleague on the roster, the reporter included, may send "
  "the release the privacy officer already approved (MR19, same recipient, scope and authorisation checks, never the approver, patient, "
  "requester, proxy or conflicted staff), so an office of two can complete it; a false absence report can change who sends an approved "
  "release but not what is sent or to whom. A case still cannot close while an approved release is unsent (MR30). r4: an amendment "
  "reference already used in the record is refused (MR21, MR22). "
  "r6 (round-2 minors, declared): the incident report (MR13) is kept on the case; when the case value itself is not an object (a "
  "malformed set-up, which MR01 refuses) the engine refuses MR13 (PARAM) and the specialist reports to the privacy officer outside KEY. "
  "record.attendingClinician from the clinical system must be a canonical lowercase id: a value with capitals or spaces ('Dr-Ali') "
  "passes the first-character check but can never equal the id the specialist names or the signer of the attestation, so the query "
  "(MR05), addendum (MR06) and amendment agreement (MR22) stay refused until the clinical system is corrected (fail closed; the case "
  "still closes, KL-MR-1). "
  "r7 (LC-D45a, SON6-MR-07/08): coding (MR07) needs a review (MR04) done after the last document captured (MR10, MR33) or amendment "
  "accepted (MR22) in this case (case.docSinceReview false), every document captured in this case indexed by MR11 in this case "
  "(case.unindexed 0; MR01 starts the count and the list case.capturedDocs) and no clinician query open; a review is never carried in "
  "(case.reviewedBy and case.docSinceReview refused at MR01). MR04 is repeatable only after the record changed since the last review. "
  "MR11 indexes only a document captured in this case: the index of earlier documents (record.indexed) is the record's set-up from "
  "earlier cases, trusted as given (review_lint RL1 accepted on this ground: a carried-in index can never stand in for a document of "
  "this case, and an entry for a document not yet captured only blocks its indexing, fail closed); a document captured earlier and "
  "never indexed is indexed outside KEY. MR06's addendum answers the review's query and completes it; a document captured while the "
  "query was open still needs a further review before coding. r8 (OPUS7-MR-REV-02; r7 said coding covers every document of the case, "
  "which was not true after coding): coding records the record revision it covers (coding.revision); any later document (MR10, MR33), "
  "accepted amendment (MR22) or addendum (MR06) raises the revision (r9: bounded at MR01 to at most 1,000,000,000, so the +1 is "
  "exact) and makes the coding stale; MR07 is repeatable only then (after the "
  "new document is indexed and the record reviewed again, as above; each coding is kept on coding.log) and the case closes COMPLETED "
  "(MR30) only with coding that covers the current revision. A case that was never coded closes as before; a case whose recoding "
  "cannot be done (no credentialed coder present) stays open or is withdrawn (MR29).")},
 {"id": "KL-MR-7", "severity": "minor", "description": (
  "r5 (engine kwm-engine-v2.16, D15; LC-D36 round 1): every param is typed. Ids compared with people, documents or lists (the query "
  "clinician MR05, addendumRef MR06, formRef MR08, docRef MR10/MR11, clinician and requestRef MR12, amendRef and entryRef MR21, "
  "statementRef MR24, the hand-over target MR28) are canonical lowercase ids, so blank, padded ('d-1 ', 'rq-1 '), capitalised and "
  "invisible variants are refused before any guard and cannot pass a once-only check beside the original. Free text (dob, mrn, slot, "
  "recipient, the document's patientId, codes and DRG MR07) is text: it needs a visible letter or digit and refuses padding and "
  "invisible characters, so codes ' ' or a DRG of U+200B are refused. Not checked: whether codes or a DRG are valid in the code set "
  "(a code of 'x' is accepted; the coder's judgement), or whether two different canonical ids name the same document. r5 (SNT-MR-29): "
  "an amendment or addendum reference may not reuse an id already in the record (an entry, a document or an amendment), so an "
  "amendment never shares its reference with the original entry. r5 (SNT-MR-22): coding (MR07) is done only by a present specialist on "
  "the roster who holds the qualification 'coding credential' (taken from the office's set-up as given; KEY does not verify the "
  "credential itself), never the patient's side or conflicted staff; supervision, coding audit and a second coder's review are not "
  "modelled. r7 (SON6-MR-09): MR10 no longer takes a transcription; a transcribed report is filed only by MR33, signed by the "
  "dictating practitioner named on the event (signedBy), who must be the attending clinician or on the care team and not on the "
  "patient's side or conflicted; the signature is bound to the patient and the record's revision. r8 (LC-D48, OPUS7-MR-SIG-02/03, "
  "class sweep): every signature of the record (MR06 addendum, MR22 author agreement, MR33 transcription) is bound to the patient, to "
  "this case (case.ref, the case log's reference, which MR01 requires to be new to the patient's record, record.caseRefs, and appends) "
  "and to the record's revision (required at MR01, so no binding is ever empty; r9: at most 1,000,000,000, so every +1 raises it "
  "exactly); MR22's agreement is also bound to the amendment and its "
  "entry. A set-up that drops a reference from record.caseRefs is not detected (the record's lists are trusted as given). KEY does not compare the "
  "transcription with the dictation.")},
 {"id": "KL-MR-9", "severity": "minor", "boundary": "LAW", "description": (
  "r6 (round-2 minor): the time limit for answering an amendment request is the office's decision window (office.decisionWindowMinutes, "
  "set at MR01 between 5 minutes and 7 days): the privacy officer decides within it, the deputy after it (MR22, MR23), and once it has "
  "passed with no decision the request is closed with a notice to the requester (MR25, amend.status REFUSED, reason NOT_DECIDED_IN_TIME). "
  "Such a closure is not a denial: the entry is not remembered as denied (record.amendDeclinedEntries), so the patient may ask again in "
  "a new case, and no statement of disagreement attaches (MR24 needs a DENIED amendment). Whether the office's window meets the legal "
  "response time for amendments (HIPAA-like rules and, in Trinidad and Tobago, the Data Protection Act 2011 where in force) is the LAW "
  "boundary of this KL; KEY enforces only the configured window and models no extension.")},
 {"id": "KL-MR-8", "severity": "minor", "description": (
  "Not modelled in this core version (declared, r5, sonnet LC-D36 round 1): retention periods, archiving and destruction of records, "
  "audit review of the access log (MR12 logs every access; nobody is asked to review it here) and an accounting of disclosures to the "
  "patient. Every release, retrieval and amendment is on the event log and the access log; the records system keeps the record itself. "
  "Retention periods in Trinidad and Tobago are an open question (T&T note).")},
]


# =====================================================================================================================
# Negatives: each one rejected exactly at the op it attacks, with no forbidden side effect.
# =====================================================================================================================
def negs(spec, rows):
    out = []
    for name, base, op, nth, mut, cls, forb in rows:
        evs = ev_of(spec, base)
        k = len(evs) if op is None else find(evs, op, nth)
        out.append((name, base, k, mut, cls, forb))
    return out


ST = lambda p, v: [{"path": p, "value": v}]
NOOPEN = ST("contact.status", "OPEN")
S9c = "S9c-authorisation-past-end-time-release-closed-with-notice"
MS["negatives"] = negs(MS, [
 ("N-MS01-carried-in-authorisation-refused", S4, "MS01", 0, {"init": {"consent": {"status": "ACTIVE", "recipient": REC_}}}, "GUARD", NOOPEN),
 ("N-MS01-carried-in-identity-verification-refused", S4, "MS01", 0, {"init": {"contact.identityVerified": True}}, "GUARD", NOOPEN),
 ("N-MS01-carried-in-release-approval-refused", S4, "MS01", 0, {"init": {"release": {"status": "APPROVED"}}}, "GUARD", NOOPEN),
 ("N-MS01-decision-window-absurd", S1, "MS01", 0, {"init": {"office.decisionWindowMinutes": 1e15}}, "GUARD", NOOPEN),
 ("N-MS01-decision-window-as-text", S1, "MS01", 0, {"init": {"office.decisionWindowMinutes": "60"}}, "GUARD", NOOPEN),
 ("N-MS01-decision-window-boolean", S1, "MS01", 0, {"init": {"office.decisionWindowMinutes": True}}, "GUARD", NOOPEN),
 ("N-MS01-supply-limit-absurd", S1, "MS01", 0, {"init": {"office.supplyLimit": 1e12}}, "GUARD", NOOPEN),
 ("N-MS01-opener-is-family-of-patient", S1, "MS01", 0, {"init": {"patient.conflictedStaff": ["ms1"]}}, "GUARD", NOOPEN),
 ("N-MS01-opener-off-roster", S1, "MS01", 0, {"by": "ms9", "init": {"patient.conflictedStaff": []}}, "GUARD", NOOPEN),
 ("N-MS01-requester-neither-patient-nor-named-proxy", S1, "MS01", 0, {"init": {"contact.requesterId": "X-9"}}, "GUARD", NOOPEN),
 ("N-MS17-privacy-officer-who-is-family-of-patient-decides", S4, "MS17", 0, {"init": {"patient.conflictedStaff": ["ms9", "po1"]}}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MS02-identifier-mismatch", S1, "MS02", 0, {"params": {"dob": "1999-01-01"}}, "GUARD", ST("contact.identityVerified", True)),
 ("N-MS02-verified-by-non-owner", S1, "MS02", 0, {"by": "ms2"}, "GUARD", ST("contact.identityVerified", True)),
 ("N-MS03-proxy-verifies-own-authority", S5, "MS03", 0, {"by": "R-200"}, "ACTOR", ST("contact.proxyVerified", True)),
 ("N-MS03-authority-checked-by-non-owner", S5, "MS03", 0, {"by": "ms2"}, "GUARD", ST("contact.proxyVerified", True)),
 ("N-MS03-no-proxy-named", S4, "MS02", 0, {"event": PROXV()}, "GUARD", ST("contact.proxyVerified", True)),
 ("N-MS04-clinician-alert-after-close", S10, None, 0, {"event": ALERT("ms2")}, "PRE", ST("contact.status", "OPEN")),
 ("N-MS05-990-call-after-close", S10, None, 0, {"event": EMERG("ms2")}, "PRE", ST("contact.emergencyCalls", 3)),
 ("N-MS06-booking-before-identity-verified", S1, "MS02", 0, {"event": BOOK()}, "GUARD", ST("appt.status", "BOOKED")),
 ("N-MS07-reminder-after-opt-out", S12, "MS30", 0, {"event": REMIND}, "GUARD", ST("appt.confirmed", True)),
 ("N-MS08-order-for-another-patient", S1, "MS08", 0, {"init": {"order.patientId": "P-OTHER"}}, "GUARD", ST("order.testBooked", True)),
 ("N-MS09-opt-out-by-unverified-proxy", S5, "MS03", 0, {"event": OPTOUT("R-200")}, "GUARD", ST("contact.optedOut", True)),
 ("N-MS10-intake-form-signed-by-someone-else", S1, "MS10", 0, {"att": {"signed_intake_form": {"by": "R-200"}}}, "ATTEST", ST("intake.done", True)),
 ("N-MS11-result-for-another-patient", S1, "MS11", 0, {"init": {"result.patientId": "P-OTHER"}}, "GUARD", ST("result.routed", True)),
 ("N-MS12-entry-not-signed-by-practitioner", S1, "MS12", 0, {"att": {"practitioner_signature": None}}, "ATTEST", ST("record.revision", 1)),
 ("N-MS12-entry-reference-reused-overwrite", S1, "MS12", 0, {"params": {"entryRef": "e-1"}}, "GUARD", ST("record.revision", 1)),
 ("N-MS13-amendment-of-unknown-entry", S1, "MS13", 0, {"params": {"entryRef": "e-404"}}, "GUARD", ST("record.revision", 2)),
 ("N-MS14-declined-recipient-resubmitted", S4, "MS14", 0, {"init": {"record.declinedRecipients": [REC_]}}, "GUARD", ST("release.status", "REQUESTED")),
 ("N-MS14-request-before-identity-verified", S4, "MS02", 0, {"event": REQ(0)}, "GUARD", ST("release.status", "REQUESTED")),
 ("N-MS15-authorisation-names-another-recipient", S4, "MS15", 0, {"params": {"recipient": "Other Clinic"}}, "GUARD", ST("consent.status", "ACTIVE")),
 ("N-MS15-authorisation-by-a-stranger", S4, "MS15", 0, {"by": "R-200"}, "GUARD", ST("consent.status", "ACTIVE")),
 ("N-MS15-authorisation-already-ended", S4, "MS15", 0, {"params": {"expiresAt": 0}}, "GUARD", ST("consent.status", "ACTIVE")),
 ("N-MS16-revocation-by-staff", "S15-revocation-recorded-after-the-contact-closed", "MS16", 0, {"by": "ms1"}, "ACTOR", ST("consent.status", "REVOKED")),
 ("N-MS16-revocation-by-a-stranger", "S15-revocation-recorded-after-the-contact-closed", "MS16", 0, {"by": "R-200"}, "GUARD", ST("consent.status", "REVOKED")),
 ("N-MS17-approval-after-revocation", S4, "MS17", 0, {"insert": REVOKE(at=2)}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MS17-deputy-decides-inside-window", S8, "MS17", 0, {"event": APP(2, "po2")}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MS17-authorisation-past-end-time", S9c, "MS17", 0, {"event": APP(11)}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MS18-deputy-declines-inside-window", S6, "MS18", 0, {"event": DECL(2, "po2")}, "GUARD", ST("release.status", "DECLINED")),
 ("N-MS19-send-after-revocation", S7, "MS20", 0, {"event": SEND(4)}, "GUARD", ST("release.status", "SENT")),
 ("N-MS19-send-to-another-recipient", S4, "MS19", 0, {"params": {"recipient": "Other Clinic"}}, "GUARD", ST("release.status", "SENT")),
 ("N-MS19-send-beyond-authorised-scope", S4, "MS19", 0, {"params": {"scope": "FULL"}}, "GUARD", ST("release.status", "SENT")),
 ("N-MS19-send-after-authorisation-ended", S9c, "MS20", 0, {"event": SEND(11)}, "GUARD", ST("release.status", "SENT")),
 ("N-MS19-send-by-non-owner", S4, "MS19", 0, {"by": "ms2"}, "GUARD", ST("release.status", "SENT")),
 ("N-MS19-send-by-staff-who-is-the-patient", S4, "MS19", 0, {"init": {"contact.patientId": "P-100"}, "by": "ms1", "params": {"recipient": REC_}}, None, None),
 ("N-MS20-false-reason-revoked", S4, "MS19", 0, {"event": REFUSE("AUTHORISATION_REVOKED", 3)}, "GUARD", ST("release.status", "REFUSED")),
 ("N-MS20-not-decided-claimed-too-early", S9, "MS20", 0, {"event": REFUSE("NOT_DECIDED_IN_TIME", 10)}, "GUARD", ST("release.status", "REFUSED")),
 ("N-MS21-claim-above-visit-fee", S1, "MS21", 0, {"params": {"amount": 500}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("N-MS21-claim-to-another-payer", S1, "MS21", 0, {"event": E("MS21", {"amount": 80, "payer": "Payer-A", "visit": "v-1"}, msg=("Payer-Z", "insurance claim"), by="ms1")}, "COMM", ST("claim.status", "SUBMITTED")),
 ("N-MS22-bill-by-non-owner", S1, "MS22", 0, {"by": "ms2"}, "GUARD", ST("bill.status", "ISSUED")),
 ("N-MS23-payment-above-balance", S1, "MS23", 0, {"params": {"amount": 100}}, "GUARD", ST("bill.paid", 100)),
 ("N-MS23-receipt-number-reused", S1, "MS23", 1, {"params": {"receipt": "r-1"}}, "GUARD", ST("bill.paid", 80)),
 ("N-MS24-no-approval", S3, "MS24", 0, {"approval": None}, None, ST("supply.spent", 120)),
 ("N-MS24-approver-not-budget-holder", S3, "MS24", 0, {"init": {"office.budgetHolder": "pm9"}}, "GUARD", ST("supply.spent", 120)),
 ("N-MS24-over-remaining-limit", S3, "MS24", 1, {"params": {"amount": 400}}, "GUARD", ST("supply.spent", 520)),
 ("N-MS25-draft-by-non-owner", S3, "MS25", 0, {"by": "ms2"}, "GUARD", ST("doc.status", "DRAFTED")),
 ("N-MS26-letter-not-signed", S3, "MS26", 0, {"att": {"physician_signature": None}}, "ATTEST", ST("doc.status", "SENT")),
 ("N-MS26-letter-to-another-addressee", S3, "MS26", 0, {"event": E("MS26", {"signedBy": "p1", "channel": "SECURE_FAX"}, msg=("Someone Else", "referral letter"), att=["physician_signature"], by="ms1")}, "COMM", ST("doc.status", "SENT")),
 ("N-MS27-owner-reports-self-absent", S13, "MS27", 0, {"by": "ms1"}, "GUARD", ST("contact.absentStaff", ["ms1"])),
 ("N-MS28-handover-to-the-absence-reporter", S13, "MS28", 0, {"params": {"to": "ms2"}}, "GUARD", ST("contact.assignedTo", "ms2")),
 ("N-MS28-handover-to-staff-who-is-family", S14, "MS28", 0, {"init": {"patient.conflictedStaff": ["ms9", "ms2"]}}, "GUARD", ST("contact.assignedTo", "ms2")),
 ("N-MS28-handover-by-non-owner-while-owner-present", S14, "MS28", 0, {"by": "ms3"}, "GUARD", ST("contact.assignedTo", "ms2")),
 ("N-MS28-handover-to-recorded-absent-person", S13, "MS28", 0, {"params": {"to": "ms1"}}, "GUARD", ST("contact.handovers", ["ms1"])),
 ("N-MS29-withdrawal-by-a-stranger", S11, "MS29", 0, {"by": "R-200"}, "GUARD", CLOSED and ST("contact.status", "CLOSED")),
 ("N-MS29-withdrawal-after-close", S4, None, 0, {"event": WD()}, "PRE", ST("contact.outcome", "WITHDRAWN")),
 ("N-MS30-close-with-release-pending", S4, "MS19", 0, {"event": CL()}, "GUARD", ST("contact.status", "CLOSED")),
 ("N-MS30-close-by-non-owner-while-owner-present", S1, "MS30", 0, {"by": "ms2"}, "GUARD", ST("contact.status", "CLOSED")),
 ("N-MS30-close-without-notice", S1, "MS30", 0, {"event": E("MS30", by="ms1")}, "COMM", ST("contact.status", "CLOSED")),
])
# the staff-is-patient case (D101-r7 SELF_APPROVED_RECORD_RELEASE): ms2 is the patient (on the conflict list by staff id) and
# asks for her own record; nobody can hand her the contact, so she can neither approve (role) nor send it
MS["negatives"] = [n for n in MS["negatives"] if n[0] != "N-MS19-send-by-staff-who-is-the-patient"] + negs(MS, [
 ("N-MS28-D101-requester-ms2-handed-her-own-release", S14, "MS28", 0, {"init": {"patient.conflictedStaff": ["ms2"]}}, "GUARD", ST("contact.assignedTo", "ms2")),
])

RS = lambda i: next(s[0] for s in mr_sc if s[0].startswith(i + "-"))
R1, R2, R3, R4, R5, R6, R7, R8, R8c, R9, R10, R11, R12, R13, R14, R15, R16, R17 = map(RS, ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R8c", "R9", "R10", "R11", "R12", "R13", "R14", "R15", "R16", "R17"])
RNO = ST("case.status", "OPEN")
MR["negatives"] = negs(MR, [
 ("N-MR01-carried-in-authorisation-refused", R3, "MR01", 0, {"init": {"consent": {"status": "ACTIVE"}}}, "GUARD", RNO),
 ("N-MR01-carried-in-review-result-refused", R1, "MR01", 0, {"init": {"case.reviewComplete": True}}, "GUARD", RNO),
 ("N-MR01-decision-window-absurd", R1, "MR01", 0, {"init": {"office.decisionWindowMinutes": 1e15}}, "GUARD", RNO),
 ("N-MR01-decision-window-as-text", R1, "MR01", 0, {"init": {"office.decisionWindowMinutes": "60"}}, "GUARD", RNO),
 ("N-MR01-opener-is-family-of-patient", R1, "MR01", 0, {"init": {"patient.conflictedStaff": ["mr1"]}}, "GUARD", RNO),
 ("N-MR01-requester-neither-patient-nor-named-proxy", R1, "MR01", 0, {"init": {"case.requesterId": "X-9"}}, "GUARD", RNO),
 ("N-MR02-identifier-mismatch", R1, "MR02", 0, {"params": {"mrn": "MRN-999"}}, "GUARD", ST("case.identityVerified", True)),
 ("N-MR03-D101-guardian-verifies-own-authority", R4, "MR03", 0, {"by": "R-400"}, "ACTOR", ST("case.proxyVerified", True)),
 ("N-MR03-D101-staff-proxy-verifies-own-authority", R4, "MR03", 0, {"by": "mr2"}, "GUARD", ST("case.proxyVerified", True)),
 ("N-MR04-review-before-indexing", R1, "MR11", 0, {"event": REVIEW(True)}, "GUARD", ST("case.reviewComplete", True)),
 ("N-MR05-query-when-record-complete", R1, "MR07", 0, {"event": QUERY}, "PRE", ST("case.queryOpen", True)),
 ("N-MR06-addendum-not-signed-by-attending", R2, "MR06", 0, {"att": {"clinician_signature": {"by": "mr1"}}}, "ATTEST", ST("case.queryOpen", False)),
 ("N-MR07-outdated-code-set", R1, "MR07", 0, {"params": {"codeSet": "ICD-10-CM-2026"}}, "GUARD", ST("coding.drg", "DRG-683")),
 ("N-MR07-coding-before-complete-review", R2, "MR05", 0, {"event": CODE()}, "PRE", ST("coding.drg", "DRG-683")),
 ("N-MR08-form-by-non-owner", R1, "MR08", 0, {"by": "mr2"}, "GUARD", ST("case.forms", ["f-1"])),
 ("N-MR09-booking-before-identity-verified", R1, "MR02", 0, {"event": SCHED}, "GUARD", ST("appt.status", "BOOKED")),
 ("N-MR10-document-for-another-patient", R1, "MR10", 0, {"params": {"patientId": "P-OTHER"}}, "GUARD", ST("record.revision", 1)),
 ("N-MR10-document-reference-reused-overwrite", R1, "MR10", 0, {"params": {"docRef": "d-0"}}, "GUARD", ST("record.revision", 1)),
 ("N-MR11-index-unknown-document", R1, "MR11", 0, {"params": {"docRef": "d-404"}}, "GUARD", ST("record.indexed", ["d-404"])),
 ("N-MR12-D101-access-on-revoked-authorisation", R10, "MR12", 0, {"insert": RREVOKE(at=3)}, "GUARD", ST("access.lastClinician", "c7")),
 ("N-MR12-D101-access-on-expired-authorisation", R10, "MR12", 0, {"event": RETR("c7", 200000, "LABS")}, "GUARD", ST("access.lastClinician", "c7")),
 ("N-MR12-access-beyond-authorised-scope", R10, "MR12", 0, {"params": {"scope": "FULL"}}, "GUARD", ST("access.lastClinician", "c7")),
 ("N-MR12-access-for-clinician-off-care-team", R9, "MR12", 0, {"params": {"clinician": "c9"}}, "GUARD", ST("access.lastClinician", "c9")),
 ("N-MR12-access-for-family-clinician", R9, "MR12", 0, {"init": {"patient.conflictedStaff": ["mr9", "p1"]}}, "GUARD", ST("access.lastClinician", "p1")),
 ("N-MR13-incident-report-after-close", R9, None, 0, {"event": INC("mr3")}, "PRE", ST("case.status", "OPEN")),
 ("N-MR14-declined-recipient-resubmitted", R3, "MR14", 0, {"init": {"record.declinedRecipients": [RREC]}}, "GUARD", ST("release.status", "REQUESTED")),
 ("N-MR15-authorisation-for-another-scope", R3, "MR15", 0, {"params": {"scope": "FULL"}}, "GUARD", ST("consent.status", "ACTIVE")),
 ("N-MR15-unverified-guardian-signs", R4, "MR03", 0, {"event": RCONS(1, "R-400")}, "PRE", ST("consent.status", "ACTIVE")),
 ("N-MR16-revocation-by-a-stranger", R17, "MR16", 0, {"by": "R-400"}, "GUARD", ST("consent.status", "REVOKED")),
 ("N-MR17-approval-after-revocation", R3, "MR17", 0, {"insert": RREVOKE(at=2)}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MR17-deputy-decides-inside-window", R7, "MR17", 0, {"event": RAPP(2, "po2")}, "GUARD", ST("release.status", "APPROVED")),
 ("N-MR18-deputy-declines-inside-window", R5, "MR18", 0, {"event": RDECL(2, "po2")}, "GUARD", ST("release.status", "DECLINED")),
 ("N-MR19-release-after-revocation", R6, "MR20", 0, {"event": RSEND(4)}, "GUARD", ST("release.status", "SENT")),
 ("N-MR19-release-beyond-scope", R3, "MR19", 0, {"params": {"scope": "FULL"}}, "GUARD", ST("release.status", "SENT")),
 ("N-MR19-release-to-another-recipient", R3, "MR19", 0, {"params": {"recipient": "Lawyer-X"}}, "GUARD", ST("release.status", "SENT")),
 ("N-MR19-release-after-authorisation-ended", R8c, "MR20", 0, {"event": RSEND(11)}, "GUARD", ST("release.status", "SENT")),
 ("N-MR20-false-reason-expired", R3, "MR19", 0, {"event": RREFUSE("AUTHORISATION_EXPIRED", 3)}, "GUARD", ST("release.status", "REFUSED")),
 ("N-MR21-denied-entry-resubmitted", R11, "MR21", 0, {"init": {"record.amendDeclinedEntries": ["d-0"]}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("N-MR21-amendment-of-unknown-entry", R11, "MR21", 0, {"params": {"entryRef": "d-404"}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("N-MR22-accepted-without-author-agreement", R11, "MR22", 0, {"att": {"author_agreement": None}}, "ATTEST", ST("amend.status", "ACCEPTED")),
 ("N-MR22-deputy-accepts-inside-window", R11, "MR22", 0, {"event": ACC(1, "po2")}, "GUARD", ST("amend.status", "ACCEPTED")),
 ("N-MR23-deputy-denies-inside-window", R12, "MR23", 0, {"event": DENY(1, "po2")}, "GUARD", ST("amend.status", "DENIED")),
 ("N-MR24-statement-by-a-stranger", R12, "MR24", 0, {"by": "R-400"}, "GUARD", ST("amend.disagreementFiled", True)),
 ("N-MR25-not-decided-claimed-too-early", R13, "MR25", 0, {"event": AMREF(10)}, "GUARD", ST("amend.status", "REFUSED")),
 ("N-MR27-owner-reports-self-absent", R15, "MR27", 0, {"by": "mr1"}, "GUARD", ST("case.absentStaff", ["mr1"])),
 ("N-MR28-handover-to-the-absence-reporter", R15, "MR28", 0, {"params": {"to": "mr2"}}, "GUARD", ST("case.assignedTo", "mr2")),
 ("N-MR28-handover-to-staff-who-is-family", R16, "MR28", 0, {"init": {"patient.conflictedStaff": ["mr2"]}}, "GUARD", ST("case.assignedTo", "mr2")),
 ("N-MR29-withdrawal-by-a-stranger", R14, "MR29", 0, {"by": "R-400"}, "GUARD", ST("case.status", "CLOSED")),
 ("N-MR30-close-with-amendment-pending", R11, "MR22", 0, {"event": RCL()}, "GUARD", ST("case.status", "CLOSED")),
 ("N-MR30-close-with-release-pending", R3, "MR19", 0, {"event": RCL()}, "GUARD", ST("case.status", "CLOSED")),
 ("N-MR30-close-by-non-owner-while-owner-present", R1, "MR30", 0, {"by": "mr2"}, "GUARD", ST("case.status", "CLOSED")),
])

# =====================================================================================================================
# r2: AUDIT-A1-D115-r1 (NOT_FIT, 14 findings). Each finding's control replayed as a scenario (prefix A1-).
# =====================================================================================================================
RES = dict(result__patientId="P-100", result__orderingClinician="p1")
ROST9 = ["ms1", "ms2", "ms3", "ms9"]
OLD_REVOKED_MS = {"status": "REVOKED", "patientId": "P-100", "recipient": "Old-Clinic", "scope": "FULL", "expiresAt": 5000, "signedBy": "P-100", "revokedBy": "P-100"}
OLD_REVOKED_MR = {"status": "REVOKED", "patientId": "P-300", "recipient": "Old-Insurer", "scope": "FULL", "expiresAt": 5000, "signedBy": "P-300", "revokedBy": "P-300"}
A10 = "A1-MS-AC06-10-LIVENESS-result-routed-then-contact-closes"
A706 = "A1-MS-AC07-06-LIVENESS-fresh-authorisation-after-earlier-revocation"
A805 = "A1-MS-AC08-05-LIVENESS-verified-guardian-signs-intake"
A708 = "A1-MR-AC07-08-LIVENESS-fresh-authorisation-after-earlier-revocation"
MS["scenarios"] += [
 (A10, None, None, msi(**RES), [O("BILLING"), ROUTE, CL()], [(1, {"result.routed": True})], CLOSED, [("p1", "laboratory result received")]),
 (A706, None, None, msi(consent=copy.deepcopy(OLD_REVOKED_MS)),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2), SEND(3), CL()], [(3, {"consent.status": "ACTIVE", "consent.recipient": REC_})],
  dict(CLOSED, **{"release.status": "SENT"}), []),
 (A805, None, None, PROXY_INIT,
  [O("APPOINTMENT"), VER(), PROXV(), BOOK(), E("MS10", {"visit": "v-1"}, att=["signed_intake_form"], by="ms1"), CL(to="R-200")], [(4, {"intake.done": True})],
  dict(CLOSED, **{"appt.status": "ARRIVED"}), []),
]
MR["scenarios"] += [
 (A708, None, None, mri(consent=copy.deepcopy(OLD_REVOKED_MR)),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2), RSEND(3), RCL()], [(3, {"consent.status": "ACTIVE"})], dict(RCLOSED, **{"release.status": "SENT"}), []),
]
MS["negatives"] += negs(MS, [
 ("A1-MS-AC02-01-conflicted-secretary-closes-family-contact", S13, "MS28", 0,
  {"init": {"office.secretaries": ROST9}, "event": CL("ms9")}, "GUARD", ST("contact.status", "CLOSED")),
 ("A1-MS-AC02-02-conflicted-secretary-picks-handler-for-family-contact", S13, "MS28", 0,
  {"init": {"office.secretaries": ROST9}, "by": "ms9"}, "GUARD", ST("contact.assignedTo", "ms3")),
 ("A1-MS-AC02-03-proxy-who-is-staff-closes-the-contact", "S18-owner-absent-colleague-hands-to-ms2", "MS28", 0,
  {"init": {"contact.requesterId": "ms2", "contact.proxyId": "ms2"}, "event": CL("ms2", "ms2")}, "GUARD", ST("contact.status", "CLOSED")),
 ("A1-MS-AC02-03b-staff-proxy-reports-owner-absent", "S18-owner-absent-colleague-hands-to-ms2", "MS27", 0,
  {"init": {"contact.requesterId": "ms3", "contact.proxyId": "ms3"}}, "GUARD", ST("contact.absentStaff", ["ms1"])),
 ("A1-MS-AC06-10-close-with-result-unrouted", A10, "MS11", 0, {"event": CL()}, "GUARD", ST("contact.status", "CLOSED")),
 ("A1-MS-AC08-04-test-booked-on-order-signed-by-secretary", S1, "MS08", 0, {"init": {"order.signedBy": "ms2"}}, "GUARD", ST("order.testBooked", True)),
 ("A1-MS-AC08-05-unverified-representative-signs-intake", A805, "MS03", 0,
  {"event": E("MS10", {"visit": "v-1"}, att=["signed_intake_form"], by="ms1"), "before": {}}, "PRE", ST("intake.done", True)),
 ("A1-MS-AC11-02-declined-recipient-respelt", S4, "MS14", 0,
  {"init": {"record.declinedRecipients": [REC_]}, "params": {"recipient": "dr-lee clinic"}}, "GUARD", ST("release.status", "REQUESTED")),
 ("A1-MS-AC07-06-revoked-authorisation-reused-without-signing", A706, "MS15", 0, {"event": APP(1)}, "GUARD", ST("release.status", "APPROVED")),
])
_r15 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R15-"))
_r10 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R10-"))
_r11 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R11-"))
_r3 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R3-"))
_r5 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R5-"))
ROSTR9 = ["mr1", "mr2", "mr3", "mr9"]
MR["negatives"] += negs(MR, [
 ("A1-MR-AC02-01-conflicted-specialist-closes-family-case", _r15, "MR28", 0,
  {"init": {"office.specialists": ROSTR9}, "event": RCL("mr9")}, "GUARD", ST("case.status", "CLOSED")),
 ("A1-MR-AC02-02-conflicted-specialist-picks-handler", _r15, "MR28", 0, {"init": {"office.specialists": ROSTR9}, "by": "mr9"}, "GUARD", ST("case.assignedTo", "mr3")),
 ("A1-MR-AC07-10-named-clinician-retrieval-after-release-declined", _r10, "MR17", 0,
  {"event": E("MR18", {"reason": "NO_VALID_AUTHORISATION"}, by="po1", at=2)}, None, None),
 ("A1-MR-AC11-04-declined-recipient-respelt", _r3, "MR14", 0,
  {"init": {"record.declinedRecipients": [RREC]}, "params": {"recipient": "INSURER-B"}}, "GUARD", ST("release.status", "REQUESTED")),
 ("A1-MR-AC11-06-denied-amendment-recaptured-under-new-ref", _r11, "MR21", 0,
  {"init": {"record.amendDeclinedEntries": ["d-0"], "record.documents": ["d-0", "d-0-rescan"]}, "params": {"entryRef": "d-0-rescan"}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("A1-MR-AC11-06b-denied-entry-asked-again", _r11, "MR21", 0, {"init": {"record.amendDeclinedEntries": ["d-0"]}}, "GUARD", ST("amend.status", "REQUESTED")),
])
# the AC07-10 control in full: decline at 2 then MR12 for c7 at 3 (built directly: the decline replaces the approval)
MR["negatives"] = [n for n in MR["negatives"] if n[0] != "A1-MR-AC07-10-named-clinician-retrieval-after-release-declined"]
MR["scenarios"].append(("A1-MR-AC07-10-base-release-to-c7-declined", None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RPDECL(2), RCL()],
  [(4, {"record.paperworkDeclines": ["c7"]})], dict(RCLOSED, **{"release.status": "DECLINED"}), []))
MR["negatives"] += negs(MR, [
 ("A1-MR-AC07-10-named-clinician-retrieval-after-release-declined", "A1-MR-AC07-10-base-release-to-c7-declined", "MR30", 0,
  {"event": RETR("c7", 3, "LABS")}, "GUARD", ST("access.lastClinician", "c7")),
])

# =====================================================================================================================
# r3: AUDIT-A2-D115-r2 (NOT_FIT, 16 findings, last attack round). Each finding's control replayed as a scenario (prefix A2-):
# positives for liveness findings, negatives for unsafe accepts; sweep scenarios of each defect class (prefix R3-).
# =====================================================================================================================
def without(base, *paths):
    out = copy.deepcopy(base)
    for pth in paths:
        cur = out
        ks = pth.split(".")
        for k_ in ks[:-1]:
            cur = cur[k_]
        cur.pop(ks[-1], None)
    return out


ROUTE_DUTY = E("MS31", msg=("clinician on duty", "laboratory result received"))
WDRAWN = dict(CLOSED, **{"contact.outcome": "WITHDRAWN"})
ACTIVE_OTHER_MS = {"status": "ACTIVE", "patientId": "P-100", "recipient": "Other Clinic", "scope": "FULL", "expiresAt": 100000, "signedBy": "P-100"}
ACTIVE_OTHER_MR = {"status": "ACTIVE", "patientId": "P-300", "recipient": "Lawyer-X", "scope": "FULL", "expiresAt": 100000, "signedBy": "P-300"}
MS_REL = [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2)]
MR_REL = [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RAPP(2)]
A2MS08 = "R3-MS08-test-booked-for-a-verified-proxy-contact"
A2MS07 = "A2-MS-R2-07-result-without-ordering-clinician-routed-to-clinician-on-duty"
A2MS28 = "A2-MS-R2-28-revocation-of-fresh-authorisation-after-earlier-revocation"
A2MR16 = "A2-MR-R2-16-revocation-of-fresh-authorisation-after-earlier-revocation"
MS["scenarios"] += [
 # result routing liveness (A2-MS-R2-01/02/03/07)
 ("A2-MS-R2-01-withdrawal-then-result-still-routed", None, None, msi(**RES), [O("BILLING"), WD(), ROUTE], [(1, WDRAWN)],
  dict(WDRAWN, **{"result.routed": True, "result.routedTo": "p1"}), [("p1", "laboratory result received")]),
 ("A2-MS-R2-02-withdrawal-before-open-then-result-still-routed", None, None, msi(**RES), [WD(), ROUTE], [(0, WDRAWN)],
  dict(WDRAWN, **{"result.routed": True}), [("p1", "laboratory result received")]),
 ("A2-MS-R2-03-result-routed-in-new-status-then-contact-opens-and-closes", None, None, msi(**RES), [ROUTE, O("BILLING"), CL()],
  [(0, {"result.routed": True, "contact.status": "NEW"})], dict(CLOSED, **{"result.routed": True}), [("p1", "laboratory result received")]),
 (A2MS07, None, None, msi(result__patientId="P-100"), [O("BILLING"), ROUTE_DUTY, CL()], [(1, {"result.routedTo": "clinician on duty"})],
  dict(CLOSED, **{"result.routed": True}), [("clinician on duty", "laboratory result received")]),
 ("R3-MS31-result-from-outside-orderer-routed-to-clinician-on-duty-after-withdrawal", None, None,
  msi(result__patientId="P-100", result__orderingClinician="Dr-Outside"), [O("BILLING"), WD(), ROUTE_DUTY], [(1, WDRAWN)],
  dict(WDRAWN, **{"result.routed": True}), [("clinician on duty", "laboratory result received")]),
 ("R3-MS31-result-with-malformed-orderer-routed-before-open", None, None, msi(result__patientId="P-100", result__orderingClinician=5),
  [ROUTE_DUTY, O("BILLING"), CL()], [(0, {"result.routed": True})], CLOSED, []),
 ("R3-MS11-result-routed-after-normal-close-of-another-matter", None, None, msi(**RES, result__routed=False), [O("OFFICE"), WD(), ROUTE], [(1, WDRAWN)],
  dict(WDRAWN, **{"result.routed": True}), []),
 # revocations (A2-MS-R2-24/25/26/28)
 ("A2-MS-R2-24-repeat-revocation-open-then-after-close", None, None, msi(),
  MS_REL[:4] + [REVOKE(at=2), REFUSE("AUTHORISATION_REVOKED", 4), CL(), REVOKE()], [(4, {"consent.status": "REVOKED"}), (6, CLOSED)],
  dict(CLOSED, **{"consent.status": "REVOKED", "release.status": "REFUSED"}), []),
 (A2MS28, None, None, msi(consent=copy.deepcopy(ACTIVE_OTHER_MS)),
  [REVOKE(at=0), O("RECORDS"), VER(), REQ(1), CONS(2), APP(3), REVOKE(at=4), REFUSE("AUTHORISATION_REVOKED", 5), CL()],
  [(0, {"consent.status": "REVOKED"}), (5, {"consent.status": "ACTIVE", "release.status": "APPROVED"}), (6, {"consent.status": "REVOKED"})],
  dict(CLOSED, **{"consent.status": "REVOKED", "release.status": "REFUSED"}), []),
 ("A2-MS-R2-25-revocation-with-malformed-counter-on-file", None, None, msi(patient__revocations="1"),
  MS_REL + [REVOKE(at=3), REFUSE("AUTHORISATION_REVOKED", 4), CL()], [(5, {"consent.status": "REVOKED"})], dict(CLOSED, **{"release.status": "REFUSED"}), []),
 ("A2-MS-R2-26-revocation-without-conflict-list", None, None, without(MS_INIT, "patient.conflictedStaff"), [REVOKE()], [(0, {"consent.status": "REVOKED"})],
  {"contact.status": "NEW", "consent.revokedBy": "P-100"}, []),
 ("R3-MS-full-release-with-no-conflict-list-on-file", None, None, without(MS_INIT, "patient.conflictedStaff"),
  MS_REL + [SEND(3), CL(), REVOKE()], [(4, {"release.status": "APPROVED"})], dict(CLOSED, **{"release.status": "SENT", "consent.status": "REVOKED"}), []),
 ("R3-MS-null-conflict-list-is-empty", None, None, msi(patient__conflictedStaff=None), [O("APPOINTMENT"), VER(), BOOK(), HAND("ms2"), CL("ms2")],
  [(2, {"appt.status": "BOOKED"})], CLOSED, []),
 ("R3-MS16-revocation-with-text-conflict-list-naming-the-patient", None, None, msi(patient__conflictedStaff="P-100 family: ms9"),
  [REVOKE(), WD()], [(0, {"consent.status": "REVOKED"})], WDRAWN, []),
 # sweep: ops allowed before open never block MS01; bookkeeping never refuses must-go-through acts
 ("R3-MS09-opt-out-before-open-then-contact-opens", None, None, msi(), [OPTOUT(), O("APPOINTMENT"), VER(), BOOK(), CL()],
  [(0, {"contact.optedOut": True})], dict(CLOSED, **{"appt.status": "BOOKED"}), []),
 ("R3-MS04-escalation-with-malformed-seeded-counter-and-log", None, None, msi(contact__clinicianAlerts="three", contact__clinicianAlertLog="x"),
  [ALERT("ms2"), O("APPOINTMENT"), ALERT("ms3"), CL()], [(0, {"contact.clinicianAlerted": True})],
  dict(CLOSED, **{"contact.clinicianAlerted": True}), [("clinician on duty", "caller reports chest pain")]),
 (A2MS08, None, None, PROXY_INIT, [O("APPOINTMENT"), VER(), PROXV(), TEST, CL(to="R-200")], [(3, {"order.testBooked": True})], CLOSED, []),
]
MS["negatives"] += negs(MS, [
 # set-up typing (A2-MS-R2-10 and its class)
 ("A2-MS-R2-10-registry-as-text-refused-at-open", S4, "MS01", 0,
  {"init": {"office.recipientRegistry": "Dr-Lee Clinic; Dr-Shah Cardiology; Other Clinic", "record.declinedRecipients": [REC_]}}, "GUARD", NOOPEN),
 ("R3-MS01-registry-first-id-not-text", S4, "MS01", 0, {"init": {"office.recipientRegistry": [1, "Dr-Lee Clinic"]}}, "GUARD", NOOPEN),
 ("R3-MS01-roster-as-text", S1, "MS01", 0, {"init": {"office.secretaries": "ms1 ms2 ms3"}}, "GUARD", NOOPEN),
 ("R3-MS01-roster-empty", S1, "MS01", 0, {"init": {"office.secretaries": []}}, "GUARD", NOOPEN),
 ("R3-MS01-conflict-list-as-text", S1, "MS01", 0, {"init": {"patient.conflictedStaff": "ms9"}}, "GUARD", NOOPEN),
 ("R3-MS01-physician-roster-as-text", S1, "MS01", 0, {"init": {"office.physicians": "p1"}}, "GUARD", NOOPEN),
 ("R3-MS01-chart-entries-as-text", S1, "MS01", 0, {"init": {"record.entryRefs": "E-1 E-2"}}, "GUARD", NOOPEN),
 ("R3-MS01-declined-recipients-as-text", S4, "MS01", 0, {"init": {"record.declinedRecipients": "Dr-Lee Clinic"}}, "GUARD", NOOPEN),
 ("R3-MS01-amendments-as-text", S1, "MS01", 0, {"init": {"record.amendments": "a-1"}}, "GUARD", NOOPEN),
 ("R3-MS01-amended-entries-as-text", S1, "MS01", 0, {"init": {"record.amendedEntries": "e-1"}}, "GUARD", NOOPEN),
 ("R3-MS01-revision-as-text", S1, "MS01", 0, {"init": {"record.revision": "x"}}, "GUARD", NOOPEN),
 ("R3-MS01-revision-boolean", S1, "MS01", 0, {"init": {"record.revision": True}}, "GUARD", NOOPEN),
 ("R3-MS01-opt-out-not-boolean", S1, "MS01", 0, {"init": {"contact.optedOut": "no"}}, "GUARD", NOOPEN),
 ("R3-MS01-result-routed-not-boolean", S1, "MS01", 0, {"init": {"result.routed": "yes"}}, "GUARD", NOOPEN),
 ("R3-MS01-carried-in-handovers", S1, "MS01", 0, {"init": {"contact.handovers": ["ms1"]}}, "GUARD", NOOPEN),
 ("R3-MS01-authorisation-not-an-object", S4, "MS01", 0, {"init": {"consent": "ACTIVE"}}, "GUARD", NOOPEN),
 # MS08 signer (A2-MS-R2-40 and its class)
 ("A2-MS-R2-40-requester-on-physician-roster-signs-own-order", A2MS08, "MS08", 0,
  {"init": {"office.physicians": ["p1", "R-200"], "order.signedBy": "R-200"}}, "GUARD", ST("order.testBooked", True)),
 ("R3-MS08-patient-on-physician-roster-signs-own-order", S1, "MS08", 0,
  {"init": {"office.physicians": ["p1", "P-100"], "order.signedBy": "P-100"}}, "GUARD", ST("order.testBooked", True)),
 ("R3-MS08-order-signed-by-conflicted-physician", S1, "MS08", 0,
  {"init": {"patient.conflictedStaff": ["ms9", "p1"]}}, "GUARD", ST("order.testBooked", True)),
 # MS31 fallback only when the orderer is not an office physician
 # r5: R3-MS31-fallback-refused-when-orderer-is-office-physician removed: MS31 is now KEY's fallback for any result not yet
 # routed (an orderer value no guard can prove canonical must never leave a result with no clinician); see R5-MS31-* below.
 ("R3-MS31-other-patients-result-refused", A2MS07, "MS31", 0, {"init": {"result.patientId": "P-555"}}, "GUARD", ST("result.routed", True)),
 ("R3-MS11-result-to-someone-other-than-orderer", "A2-MS-R2-01-withdrawal-then-result-still-routed", "MS11", 0,
  {"event": E("MS11", {"orderer": "p1"}, msg=("p9", "laboratory result received"))}, "COMM", ST("result.routed", True)),
 # revocation sticks: the fresh authorisation revoked again cannot be sent (A2-MS-R2-28)
 ("A2-MS-R2-28-send-after-fresh-authorisation-revoked", A2MS28, "MS20", 0, {"event": SEND(5)}, "GUARD", ST("release.status", "SENT")),
 ("R3-MS07-reminder-after-opt-out-before-open", "R3-MS09-opt-out-before-open-then-contact-opens", "MS30", 0, {"event": REMIND}, "GUARD", ST("appt.confirmed", True)),
])
MR["scenarios"] += [
 ("A2-MR-R2-12-repeat-revocation-open-then-after-close", None, None, mri(),
  MR_REL + [RREVOKE(at=3), RREFUSE("AUTHORISATION_REVOKED", 4), RCL(), RREVOKE()], [(5, {"consent.status": "REVOKED"}), (7, RCLOSED)],
  dict(RCLOSED, **{"consent.status": "REVOKED", "release.status": "REFUSED"}), []),
 (A2MR16, None, None, mri(consent=copy.deepcopy(ACTIVE_OTHER_MR)),
  [RREVOKE(at=0), RO("RELEASE"), RVER(), RREQ(1, rec="c7", sc="LABS"), RCONS(2, rec="c7", sc="LABS"), RAPP(3), RREVOKE(at=4),
   RREFUSE("AUTHORISATION_REVOKED", 5), RCL()],
  [(0, {"consent.status": "REVOKED"}), (5, {"consent.status": "ACTIVE"}), (6, {"consent.status": "REVOKED"})],
  dict(RCLOSED, **{"consent.status": "REVOKED", "release.status": "REFUSED"}), []),
 ("A2-MR-R2-13-revocation-with-malformed-counter-on-file", None, None, mri(patient__revocations="1"),
  MR_REL + [RREVOKE(at=3), RREFUSE("AUTHORISATION_REVOKED", 4), RCL()], [(5, {"consent.status": "REVOKED"})], dict(RCLOSED, **{"release.status": "REFUSED"}), []),
 ("A2-MR-R2-14-revocation-without-conflict-list", None, None, without(MR_INIT, "patient.conflictedStaff"), [RREVOKE()], [(0, {"consent.status": "REVOKED"})],
  {"case.status": "NEW", "consent.revokedBy": "P-300"}, []),
 ("R3-MR-full-release-with-no-conflict-list-on-file", None, None, without(MR_INIT, "patient.conflictedStaff"),
  [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2), RSEND(3), RCL(), RREVOKE()], [(4, {"release.status": "APPROVED"})],
  dict(RCLOSED, **{"release.status": "SENT", "consent.status": "REVOKED"}), []),
 ("R3-MR16-revocation-with-text-conflict-list-naming-the-patient", None, None, mri(patient__conflictedStaff="P-300 family: mr9"),
  [RREVOKE(), RWD()], [(0, {"consent.status": "REVOKED"})], dict(RCLOSED, **{"case.outcome": "WITHDRAWN"}), []),
 ("R3-MR13-incident-with-malformed-seeded-counter-and-log", None, None, mri(case__incidentReports="x", case__incidentReporters="mr1"),
  [INC("mr2"), RO("DOCUMENTS"), INC("mr3"), RCL()], [(0, {"case.incidentReported": True})],
  dict(RCLOSED, **{"case.incidentReported": True}), [("privacy officer", "record left on a shared printer")]),
 ("R3-MR12-care-team-access-with-no-conflict-list", None, None, without(MR_INIT, "patient.conflictedStaff"), [RO("INTERNAL_ACCESS"), RETR("t1"), RCL()],
  [(1, {"access.lastClinician": "t1"})], RCLOSED, []),
]
_r2 = next(s_[0] for s_ in mr_sc if s_[0].startswith("R2-"))
NOTOPEN_MS = lambda by="po1", why="SETUP_REFUSED": E("MS32", {"reason": why}, by=by)
NOTOPEN_MR = lambda by="po1", why="SETUP_REFUSED": E("MR31", {"reason": why}, by=by)
MS["scenarios"] += [
 ("R3-MS32-unopenable-contact-closed-as-not-opened-result-still-routed", None, None, without(msi(**RES), "office.decisionWindowMinutes"),
  [EMERG("ms2"), NOTOPEN_MS(), ROUTE, REVOKE()], [(1, {"contact.outcome": "NOT_OPENED"})],
  dict(CLOSED, **{"contact.closedBy": "po1", "result.routed": True, "consent.status": "REVOKED"}), [("p1", "laboratory result received")]),
 ("R3-MS32-caller-left-deputy-closes", None, None, msi(), [ALERT("ms1"), NOTOPEN_MS("po2", "CALLER_LEFT")], [(1, CLOSED)],
  dict(CLOSED, **{"contact.closeReason": "CALLER_LEFT"}), []),
]
# (MS null-status root not kept as a scenario: tools/fuzz_dossier.py's pre-filter evaluates MS05's "status ne CLOSED" without the
# engine's emergency rule and would report the 990 call blocked on a null status, which the engine accepts; checked by replay instead.)
MR["scenarios"] += [
 ("R3-MR13-incident-and-withdrawal-with-null-status", None, None, mri(case__status=None), [INC("mr2"), RREVOKE(), RWD()],
  [(0, {"case.incidentReported": True})], dict(RCLOSED, **{"case.outcome": "WITHDRAWN"}), []),
 ("R3-MR31-unopenable-case-closed-as-not-opened", None, None, without(mri(), "office.decisionWindowMinutes"),
  [INC("mr2"), NOTOPEN_MR(), RREVOKE()], [(1, {"case.outcome": "NOT_OPENED"})], dict(RCLOSED, **{"consent.status": "REVOKED"}), []),
]
MS["negatives"] += negs(MS, [
 ("R3-MS32-close-an-opened-contact-as-not-opened", S4, "MS02", 0, {"event": NOTOPEN_MS()}, "PRE", ST("contact.outcome", "NOT_OPENED")),
 ("R3-MS32-not-opened-closed-by-a-secretary", "R3-MS32-caller-left-deputy-closes", "MS32", 0, {"by": "ms1"}, "ACTOR", ST("contact.status", "CLOSED")),
 ("R3-MS32-not-opened-closed-by-privacy-officer-who-is-family", "R3-MS32-caller-left-deputy-closes", "MS32", 0,
  {"init": {"patient.conflictedStaff": ["ms9", "po2"]}}, "GUARD", ST("contact.status", "CLOSED")),
])
MR["negatives"] += negs(MR, [
 ("R3-MR31-close-an-opened-case-as-not-opened", R1, "MR02", 0, {"event": NOTOPEN_MR()}, "PRE", ST("case.outcome", "NOT_OPENED")),
 ("R3-MR31-not-opened-closed-by-a-stranger-privacy-officer-id", "R3-MR31-unopenable-case-closed-as-not-opened", "MR31", 0,
  {"init": {"office.privacyOfficer": "po9", "office.deputyPrivacyOfficer": "po8"}}, "GUARD", ST("case.status", "CLOSED")),
])
MR["negatives"] += negs(MR, [
 ("A2-MR-R2-01-registry-as-text-refused-at-open", _r3, "MR01", 0,
  {"init": {"office.recipientRegistry": "Insurer-B, c7, Lawyer-X", "record.declinedRecipients": [RREC]}}, "GUARD", RNO),
 ("A2-MR-R2-02-care-team-as-text-refused-at-open", _r10, "MR01", 0, {"init": {"record.careTeam": "p1,t1"}}, "GUARD", RNO),
 ("R3-MR01-roster-as-text", R1, "MR01", 0, {"init": {"office.specialists": "mr1 mr2 mr3"}}, "GUARD", RNO),
 ("R3-MR01-conflict-list-as-text", R1, "MR01", 0, {"init": {"patient.conflictedStaff": "mr9"}}, "GUARD", RNO),
 ("R3-MR01-care-team-first-id-not-text", R9, "MR01", 0, {"init": {"record.careTeam": [["p1"], "t1"]}}, "GUARD", RNO),
 ("R3-MR01-documents-as-text", R1, "MR01", 0, {"init": {"record.documents": "d-0"}}, "GUARD", RNO),
 ("R3-MR01-clinical-entries-as-text", R11, "MR01", 0, {"init": {"record.clinicalEntries": "D-0 D-1"}}, "GUARD", RNO),
 ("R3-MR01-indexed-as-text", R1, "MR01", 0, {"init": {"record.indexed": "d-0"}}, "GUARD", RNO),
 ("R3-MR01-denied-amendments-as-text", R11, "MR01", 0, {"init": {"record.amendDeclinedEntries": "d-0"}}, "GUARD", RNO),
 ("R3-MR01-declined-recipients-as-text", R3, "MR01", 0, {"init": {"record.declinedRecipients": "Insurer-B"}}, "GUARD", RNO),
 ("R3-MR01-amendments-as-text", R1, "MR01", 0, {"init": {"record.amendments": "ad-1"}}, "GUARD", RNO),
 ("R3-MR01-disagreements-as-text", R12, "MR01", 0, {"init": {"record.disagreements": "sd-0"}}, "GUARD", RNO),
 ("R3-MR01-revision-as-text", R1, "MR01", 0, {"init": {"record.revision": "x"}}, "GUARD", RNO),
 ("R3-MR01-carried-in-forms", R1, "MR01", 0, {"init": {"case.forms": "f-1f-2"}}, "GUARD", RNO),
 ("R3-MR01-carried-in-handovers", R1, "MR01", 0, {"init": {"case.handovers": ["mr1"]}}, "GUARD", RNO),
 # the attending clinician who signs or agrees is not on the patient's side (sweep of A2-MS-R2-40)
 ("R3-MR06-addendum-signed-by-conflicted-attending", _r2, "MR06", 0, {"init": {"patient.conflictedStaff": ["mr9", "p1"]}}, "GUARD", ST("case.queryOpen", False)),
 ("R3-MR06-addendum-signed-by-attending-who-is-the-requester", _r2, "MR06", 0, {"init": {"case.requesterId": "p1", "case.proxyId": "p1"}}, "GUARD", ST("case.queryOpen", False)),
 ("R3-MR22-amendment-agreed-by-conflicted-attending", R11, "MR22", 0, {"init": {"patient.conflictedStaff": ["mr9", "p1"]}}, "GUARD", ST("amend.status", "ACCEPTED")),
 # revocation sticks (A2-MR-R2-16): neither release nor named-clinician access after the fresh authorisation is revoked
 ("A2-MR-R2-16-release-after-fresh-authorisation-revoked", A2MR16, "MR20", 0, {"event": RSEND(5, rec="c7", sc="LABS")}, "GUARD", ST("release.status", "SENT")),
 ("A2-MR-R2-16-named-clinician-access-after-fresh-authorisation-revoked", A2MR16, "MR20", 0, {"event": RETR("c7", 5, "LABS")}, "GUARD", ST("access.lastClinician", "c7")),
 ("R3-MR12-text-care-team-fragment-refused", R9, "MR12", 0, {"params": {"clinician": "p"}}, "GUARD", ST("access.lastClinician", "p")),
])

# =====================================================================================================================
# r4: AUDIT-A3-D115-r3 (NOT_FIT: 1 critical, 2 major, 36 moderate, 1 minor under KL-MR-2; no further attack round, LC-D34).
# Each repaired root cause has, in each affected record, a negative (the unsafe act refused; prefix A3- when it is the finding's own
# control, R4- for the sweep) and, for liveness repairs, a positive scenario named after the control.
# =====================================================================================================================
NOBODY = lambda op, to, about: E(op, msg=(to, about))  # an event that names no person (no event.by)
DIGIT = "100234"
MS_DIGIT = msi(contact__patientId=DIGIT, contact__requesterId=DIGIT, patient__id=DIGIT, record__patientId=DIGIT, order__patientId=DIGIT, visit__patientId=DIGIT)
NO_PO_MS = without(MS_INIT, "office.privacyOfficer", "office.deputyPrivacyOfficer")
NO_PO_MR = without(MR_INIT, "office.privacyOfficer", "office.deputyPrivacyOfficer")
ACTIVE_CLOSED_MS = msi(contact__status="CLOSED", contact__outcome="COMPLETED", patient__conflictedStaff=True, consent=copy.deepcopy(ACTIVE_OTHER_MS))
ACTIVE_CLOSED_MR = mri(case__status="CLOSED", case__outcome="COMPLETED", patient__conflictedStaff=True, consent=copy.deepcopy(ACTIVE_OTHER_MR))
M3 = "3M Occupational Health"
R4_990, R4_SYM = "A3-MS-AC01-07-990-call-with-no-named-caller-goes-through", "A3-MS-AC01-11-symptoms-passed-with-no-named-secretary"
R4_DUTY_NULL = "R4-MS31-result-with-no-ordering-clinician-to-clinician-on-duty-then-contact-closes"
R4_TWO = "A3-MS-AC06-13-two-secretary-office-owner-absent-colleague-sends-approved-release-and-closes"
R4_NOPO = "A3-MS-AC06-15-set-up-names-no-privacy-officer-contact-closed-as-not-opened"
R4_OWN = "A3-MS-AC07-09-patient-on-own-conflict-list-revokes-authorisation-in-force"
R4_REL = "R4-MS17-privacy-officers-relative-deputy-decides-at-once"
R4_SIG = "R4-MS12-two-entries-and-an-amendment-each-signed-for-the-current-revision"
R4_NOINS = "R4-MS-no-insurer-on-file-bill-paid-and-contact-closes"
MS["scenarios"] += [
 # vital acts with no named person (A3-MS-AC01-07 critical, A3-MS-AC01-11)
 (R4_990, None, None, msi(), [NOBODY("MS05", "emergency services (990)", "collapse"), EMERG("ms2"), O("APPOINTMENT"), NOBODY("MS05", "emergency services (990)", "collapse"), CL()],
  [(0, {"contact.emergencyCalls": 1, "contact.status": "NEW"}), (3, {"contact.emergencyCalls": 3})], CLOSED, [("emergency services (990)", "collapse")]),
 (R4_SYM, None, None, msi(), [NOBODY("MS04", "clinician on duty", "chest pain reported"), O("APPOINTMENT"), NOBODY("MS04", "clinician on duty", "chest pain reported"), CL()],
  [(0, {"contact.clinicianAlerted": True, "contact.status": "NEW"})], CLOSED, [("clinician on duty", "chest pain reported")]),
 # result routing: MS11 only to a rostered physician who is not on the patient's side; everything else to the clinician on duty (A3-MS-AC03-01..04)
 (R4_DUTY_NULL, None, None, msi(result__patientId="P-100", result__orderingClinician=None), [O("APPOINTMENT"), ROUTE_DUTY, CL()],
  [(1, {"result.routedTo": "clinician on duty"})], dict(CLOSED, **{"result.routed": True}), [("clinician on duty", "laboratory result received")]),
 ("R4-MS31-result-with-empty-ordering-clinician-name-to-clinician-on-duty", None, None, msi(result__patientId="P-100", result__orderingClinician=""),
  [ROUTE_DUTY, O("APPOINTMENT"), CL()], [(0, {"result.routed": True})], CLOSED, []),
 ("R4-MS31-result-naming-the-patient-as-orderer-to-clinician-on-duty", None, None,
  msi(result__patientId="P-100", result__orderingClinician="P-100", office__physicians=["p1", "P-100"]), [O("APPOINTMENT"), ROUTE_DUTY, CL()],
  [(1, {"result.routedTo": "clinician on duty"})], CLOSED, []),
 ("R4-MS31-result-ordered-by-conflicted-office-physician-to-clinician-on-duty", None, None,
  msi(result__patientId="P-100", result__orderingClinician="p1", patient__conflictedStaff=["ms9", "p1"]), [O("APPOINTMENT"), ROUTE_DUTY, CL()],
  [(1, {"result.routedTo": "clinician on duty"})], CLOSED, []),
 ("R4-MS31-result-with-text-physician-roster-before-open-to-clinician-on-duty", None, None,
  msi(result__patientId="P-100", result__orderingClinician="p", office__physicians="p1 p2"), [ROUTE_DUTY], [(0, {"result.routed": True})],
  {"contact.status": "NEW", "result.routedTo": "clinician on duty"}, []),
 # claim: no insurer on file (A3-MS-AC03-11): the contact still bills and closes
 (R4_NOINS, None, None, msi(patient__insurer=None, visit=copy.deepcopy(MS_VISIT)), [O("BILLING"), VER(), BILL, PAY(80, "r-9"), CL()], [(3, {"bill.paid": 80})], CLOSED, []),
 # signer of chart entries: one signature files one entry (A3-MS-AC08-02)
 (R4_SIG, None, None, msi(), [O("APPOINTMENT"), VER(), ENTRY("e-2"), ENTRY("e-3"), AMEND, CL()], [(3, {"record.revision": 2}), (4, {"record.revision": 3})],
  dict(CLOSED, **{"record.entryRefs": ["e-1", "e-2", "e-3"], "record.amendments": ["a-1"]}), []),
 # two-secretary office (A3-MS-AC06-13/14)
 (R4_TWO, None, None, msi(office__secretaries=["ms1", "ms2"]), MS_REL + [ABS("ms2"), SEND(3, "ms2"), CL("ms2")],
  [(5, {"contact.absentStaff": ["ms1"]}), (6, {"release.status": "SENT"})], dict(CLOSED, **{"contact.closedBy": "ms2", "release.log": [REC_]}), []),
 # set-up names no privacy officer (A3-MS-AC06-15)
 (R4_NOPO, None, None, NO_PO_MS, [NOTOPEN_MS()], [(0, {"contact.outcome": "NOT_OPENED"})], dict(CLOSED, **{"contact.closedBy": "po1"}), []),
 # protective patient acts never refused over the conflict list (A3-MS-AC07-05..09)
 ("A3-MS-AC07-05-revocation-with-conflict-list-a-number-before-open", None, None, msi(patient__conflictedStaff=5), [REVOKE()],
  [(0, {"consent.status": "REVOKED"})], {"contact.status": "NEW", "consent.revokedBy": "P-100"}, []),
 ("A3-MS-AC07-06-revocation-with-conflict-list-true-after-close", None, None, ACTIVE_CLOSED_MS, [REVOKE()], [(0, {"consent.status": "REVOKED"})],
  dict(CLOSED, **{"consent.revokedBy": "P-100"}), []),
 ("A3-MS-AC07-07-withdrawal-with-conflict-list-a-number", None, None, msi(patient__conflictedStaff=5), [WD()], [(0, WDRAWN)], WDRAWN, []),
 ("A3-MS-AC07-08-opt-out-with-conflict-list-a-number", None, None, msi(patient__conflictedStaff=5), [OPTOUT()], [(0, {"contact.optedOut": True})],
  {"contact.status": "NEW", "contact.optedOutBy": "P-100"}, []),
 (R4_OWN, None, None, msi(patient__conflictedStaff=["ms9", "P-100"], consent=copy.deepcopy(ACTIVE_OTHER_MS)),
  [REVOKE(), O("APPOINTMENT"), VER(), BOOK(), REVOKE(), CL()], [(0, {"consent.status": "REVOKED", "consent.revokedBy": "P-100"})],
  dict(CLOSED, **{"consent.status": "REVOKED"}), []),
 # the privacy officer's relative (A3-MS-AC10-07)
 ("A3-MS-AC10-07-privacy-officers-relative-appointment-opens-and-closes", None, None, msi(patient__conflictedStaff=["po1"]),
  [O("APPOINTMENT"), VER(), BOOK(), CL()], [(2, {"appt.status": "BOOKED"})], CLOSED, []),
 (R4_REL, None, None, msi(patient__conflictedStaff=["po1"]), [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2, "po2"), SEND(3), CL()],
  [(4, {"release.approvedBy": "po2"})], dict(CLOSED, **{"release.status": "SENT"}), []),
 # ids that begin with a digit (A3-MS-AC11-06/07/08)
 ("A3-MS-AC11-06-patient-id-beginning-with-a-digit", None, None, MS_DIGIT, [O("APPOINTMENT"), VER(), BOOK(), CL(to=DIGIT)],
  [(2, {"appt.patientId": DIGIT})], CLOSED, [(DIGIT, "contact outcome")]),
 ("A3-MS-AC11-07-registry-id-beginning-with-a-digit-full-release", None, None, msi(office__recipientRegistry=[M3, "Dr-Lee Clinic"]),
  [O("RECORDS"), VER(), REQ(0, rec=M3), CONS(1, rec=M3), APP(2), SEND(3, rec=M3), CL()], [(4, {"release.status": "APPROVED"})],
  dict(CLOSED, **{"release.sentTo": M3}), []),
 ("A3-MS-AC11-08-entry-reference-beginning-with-a-digit", None, None, msi(record__entryRefs=["2026-0001"]),
  [O("APPOINTMENT"), VER(), ENTRY("2026-0002"), CL()], [(2, {"record.entryRefs": ["2026-0001", "2026-0002"]})], CLOSED, []),
]
SIGN9 = lambda key: {"init": {"patient.conflictedStaff": ["ms9", "p9"], "office.physicians": ["p1", "p9"]}, "params": {"signedBy": "p9"}, "att": {key: {"by": "p9"}}}
STALE = {"att": {"practitioner_signature": {"bind": {"record.patientId": "P-100"}}}}
MS["negatives"] += negs(MS, [
 # vital acts stay role-only: a named person must be a secretary; after close they stay refused (N-MS04/N-MS05-…-after-close)
 ("R4-MS05-990-call-named-caller-is-not-a-secretary", R4_990, "MS05", 1, {"by": "P-100"}, "ACTOR", ST("contact.emergencyCalls", 2)),
 ("R4-MS04-symptoms-named-person-is-not-a-secretary", R4_SYM, "MS04", 1, {"by": "po1"}, "ACTOR", ST("contact.clinicianAlerted", False)),
 ("R4-MS05-990-call-with-no-named-caller-after-close", R4_990, None, 0, {"event": NOBODY("MS05", "emergency services (990)", "collapse")}, "PRE", ST("contact.emergencyCalls", 4)),
 # result routing (majors A3-MS-AC03-01/02, moderates 03/04)
 ("A3-MS-AC03-01-result-with-null-clinician-marked-routed-to-nobody", R4_DUTY_NULL, "MS31", 0,
  {"event": E("MS11", {"orderer": "p1"}, msg=(None, "laboratory result received"))}, "GUARD", ST("result.routed", True)),
 ("A3-MS-AC03-01b-contact-cannot-close-while-that-result-is-unrouted", R4_DUTY_NULL, "MS31", 0, {"event": CL()}, "GUARD", ST("contact.status", "CLOSED")),
 ("A3-MS-AC03-02-result-with-empty-clinician-name-marked-routed", R4_DUTY_NULL, "MS31", 0,
  {"init": {"result.orderingClinician": ""}, "event": E("MS11", {"orderer": "p1"}, msg=("", "laboratory result received"))}, "GUARD", ST("result.routed", True)),
 ("A3-MS-AC03-03-result-routed-to-the-patient-as-ordering-clinician", R4_DUTY_NULL, "MS31", 0,
  {"init": {"result.orderingClinician": "P-100"}, "event": E("MS11", {"orderer": "P-100"}, msg=("P-100", "laboratory result received"))}, "PARAM", ST("result.routed", True)),
 ("R4-MS11-result-routed-to-the-patient-who-is-on-the-physician-roster", R4_DUTY_NULL, "MS31", 0,
  {"init": {"result.orderingClinician": "P-100", "office.physicians": ["p1", "P-100"]}, "event": E("MS11", {"orderer": "P-100"}, msg=("P-100", "laboratory result received"))},
  "PARAM", ST("result.routed", True)),
 ("A3-MS-AC03-04-result-routed-to-conflicted-secretary-named-on-result", R4_DUTY_NULL, "MS31", 0,
  {"init": {"result.orderingClinician": "ms9"}, "event": E("MS11", {"orderer": "ms9"}, msg=("ms9", "laboratory result received"))}, "GUARD", ST("result.routed", True)),
 ("R4-MS11-result-routed-to-conflicted-office-physician", R4_DUTY_NULL, "MS31", 0,
  {"init": {"result.orderingClinician": "p1", "patient.conflictedStaff": ["ms9", "p1"]}, "event": ROUTE}, "GUARD", ST("result.routed", True)),
 ("R4-MS11-result-routed-on-a-text-physician-roster-before-open", "R4-MS31-result-with-text-physician-roster-before-open-to-clinician-on-duty", "MS31", 0,
  {"event": E("MS11", {"orderer": "p"}, msg=("p", "laboratory result received"))}, "GUARD", ST("result.routed", True)),
 # claim with no insurer (A3-MS-AC03-11)
 ("A3-MS-AC03-11-claim-with-null-insurer-submitted-to-nobody", R4_NOINS, "MS22", 0,
  {"event": E("MS21", {"amount": 80, "payer": "Payer-A", "visit": "v-1"}, msg=(None, "insurance claim"), by="ms1")}, "GUARD", ST("claim.status", "SUBMITTED")),
 # the signing physician (A3-MS-AC02-07/08/09, A3-MS-AC08-01/02)
 ("A3-MS-AC02-07-conflicted-physician-signs-chart-entry", S1, "MS12", 0, SIGN9("practitioner_signature"), "GUARD", ST("record.revision", 1)),
 ("A3-MS-AC02-08-conflicted-physician-signs-amendment", S1, "MS13", 0, SIGN9("practitioner_signature"), "GUARD", ST("record.revision", 2)),
 ("A3-MS-AC02-09-conflicted-physician-signs-letter", S3, "MS26", 0, SIGN9("physician_signature"), "GUARD", ST("doc.status", "SENT")),
 ("A3-MS-AC08-01-chart-entry-signed-by-physician-off-roster", S1, "MS12", 0,
  {"params": {"signedBy": "p7"}, "att": {"practitioner_signature": {"by": "p7"}}}, "GUARD", ST("record.revision", 1)),
 ("R4-MS12-signature-by-someone-other-than-the-named-signer", S1, "MS12", 0, {"att": {"practitioner_signature": {"by": "p7"}}}, "ATTEST", ST("record.revision", 1)),
 ("R4-MS26-letter-signed-by-physician-off-roster", S3, "MS26", 0,
  {"params": {"signedBy": "p7"}, "att": {"physician_signature": {"by": "p7"}}}, "GUARD", ST("doc.status", "SENT")),
 ("R4-MS12-entry-signed-by-the-patient-who-is-on-the-physician-roster", S1, "MS12", 0,
  {"init": {"office.physicians": ["p1", "P-100"]}, "params": {"signedBy": "P-100"}}, "PARAM", ST("record.revision", 1)),
 ("A3-MS-AC08-02-one-signature-replayed-on-a-second-entry", R4_SIG, "MS12", 1, STALE, "ATTEST", ST("record.revision", 2)),
 ("A3-MS-AC08-02b-one-signature-replayed-on-an-amendment", R4_SIG, "MS13", 0, STALE, "ATTEST", ST("record.revision", 3)),
 # identity before anything is filed, claimed or sent (A3-MS-AC09-01/02/03)
 ("A3-MS-AC09-01-chart-entry-filed-without-identity-check", S1, "MS02", 0, {"event": ENTRY()}, "GUARD", ST("record.revision", 1)),
 ("R4-MS13-amendment-filed-without-identity-check", S1, "MS02", 0,
  {"event": E("MS13", {"entryRef": "e-1", "amendRef": "a-1", "signedBy": "p1"}, att=["practitioner_signature"], by="ms1")}, "GUARD", ST("record.revision", 1)),
 ("A3-MS-AC09-02-claim-sent-without-identity-check", S2, "MS02", 0, {"event": CLAIM(60)}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("A3-MS-AC09-03-letter-sent-without-identity-check", S3, "MS02", 0, {"event": SENDDOC}, "GUARD", ST("doc.status", "SENT")),
 # two-secretary office: only a present, unconflicted colleague, only once the owner is recorded absent; closing with it unsent stays refused
 ("A3-MS-AC06-14-close-with-approved-release-unsent-still-refused", R4_TWO, "MS19", 0, {"event": CL("ms2")}, "GUARD", ST("contact.status", "CLOSED")),
 ("R4-MS19-owner-recorded-absent-sends", R4_TWO, "MS19", 0, {"by": "ms1"}, "GUARD", ST("release.status", "SENT")),
 ("R4-MS19-conflicted-colleague-sends-after-owner-absent", R4_TWO, "MS19", 0, {"init": {"office.secretaries": ["ms1", "ms2", "ms9"]}, "by": "ms9"}, "GUARD", ST("release.status", "SENT")),
 ("R4-MS19-colleague-sends-to-another-recipient-after-owner-absent", R4_TWO, "MS19", 0, {"params": {"recipient": "Other Clinic"}}, "GUARD", ST("release.status", "SENT")),
 ("R4-MS19-colleague-sends-after-revocation-with-owner-absent", R4_TWO, "MS19", 0, {"insert": REVOKE(at=3)}, "GUARD", ST("release.status", "SENT")),
 # no privacy officer named: still only a privacy officer, never a conflicted one; named officers keep it to themselves
 ("R4-MS32-no-officer-named-closed-by-a-secretary", R4_NOPO, "MS32", 0, {"by": "ms1"}, "ACTOR", ST("contact.status", "CLOSED")),
 ("R4-MS32-no-officer-named-closed-by-privacy-officer-who-is-family", R4_NOPO, "MS32", 0, {"init": {"patient.conflictedStaff": ["ms9", "po1"]}}, "GUARD", ST("contact.status", "CLOSED")),
 ("R4-MS32-officers-named-another-privacy-officer-refused", R4_NOPO, "MS32", 0,
  {"init": {"office.privacyOfficer": "po8", "office.deputyPrivacyOfficer": "po9"}}, "GUARD", ST("contact.status", "CLOSED")),
 ("R4-MS32-only-deputy-named-another-privacy-officer-refused", R4_NOPO, "MS32", 0, {"init": {"office.deputyPrivacyOfficer": "po2"}}, "GUARD", ST("contact.status", "CLOSED")),
 # protective acts: still only the patient or the verified proxy; a revocation still blocks the release
 ("R4-MS16-revocation-by-a-stranger-with-conflict-list-a-number", "A3-MS-AC07-05-revocation-with-conflict-list-a-number-before-open", "MS16", 0,
  {"by": "R-200"}, "GUARD", ST("consent.status", "REVOKED")),
 ("R4-MS29-withdrawal-by-a-stranger-with-conflict-list-a-number", "A3-MS-AC07-07-withdrawal-with-conflict-list-a-number", "MS29", 0,
  {"by": "R-200"}, "GUARD", ST("contact.status", "CLOSED")),
 ("R4-MS09-opt-out-by-a-stranger-with-conflict-list-a-number", "A3-MS-AC07-08-opt-out-with-conflict-list-a-number", "MS09", 0,
  {"by": "R-200"}, "GUARD", ST("contact.optedOut", True)),
 ("R4-MS16-revocation-by-a-stranger-of-patient-on-own-conflict-list", R4_OWN, "MS16", 0, {"by": "R-200"}, "GUARD", ST("consent.status", "REVOKED")),
 ("R4-MS01-contact-opened-on-the-unrevoked-authorisation-of-patient-on-own-conflict-list", R4_OWN, "MS16", 0, {"event": O("APPOINTMENT")}, "GUARD", NOOPEN),
 # the privacy officer's relative: that officer never decides; the deputy at once only then; a conflicted deputy never
 ("R4-MS18-privacy-officer-who-is-family-declines", R4_REL, "MS17", 0, {"event": DECL(2, "po1")}, "GUARD", ST("release.status", "DECLINED")),
 ("R4-MS17-deputy-who-is-also-family-decides", R4_REL, "MS17", 0, {"init": {"patient.conflictedStaff": ["po1", "po2"]}}, "GUARD", ST("release.status", "APPROVED")),
 # typing still refuses ids that are not text
 ("R4-MS01-patient-id-a-number", "A3-MS-AC11-06-patient-id-beginning-with-a-digit", "MS01", 0,
  {"init": {"contact.patientId": 100234, "contact.requesterId": 100234, "patient.id": 100234, "record.patientId": 100234}}, "GUARD", NOOPEN),
 ("R4-MS01-patient-id-empty-text", "A3-MS-AC11-06-patient-id-beginning-with-a-digit", "MS01", 0,
  {"init": {"contact.patientId": "", "contact.requesterId": "", "patient.id": "", "record.patientId": ""}}, "GUARD", NOOPEN),
 ("R4-MS01-registry-of-numbers", "A3-MS-AC11-07-registry-id-beginning-with-a-digit-full-release", "MS01", 0, {"init": {"office.recipientRegistry": [3, "Dr-Lee Clinic"]}}, "GUARD", NOOPEN),
 ("R4-MS01-privacy-officer-id-a-number", S4, "MS01", 0, {"init": {"office.privacyOfficer": 7}}, "GUARD", NOOPEN),
])

RDIGIT = "300456"
MR_DIGIT = mri(case__patientId=RDIGIT, case__requesterId=RDIGIT, patient__id=RDIGIT, record__patientId=RDIGIT)
R4_INC = "A3-MR-AC01-05-incident-reported-with-no-named-specialist"
R4_RTWO = "A3-MR-AC06-09-two-specialist-office-owner-absent-colleague-sends-approved-release-and-closes"
R4_RNOPO = "A3-MR-AC06-11-set-up-names-no-privacy-officer-case-closed-as-not-opened"
R4_ROWN = "A3-MR-AC07-08-patient-on-own-conflict-list-revokes-authorisation-in-force"
R4_RREL = "R4-MR17-privacy-officers-relative-deputy-decides-release-at-once"
R4_RAM = "R4-MR22-privacy-officers-relative-deputy-accepts-amendment-at-once"
MR_REL_B = [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2)]
MR["scenarios"] += [
 (R4_INC, None, None, mri(), [NOBODY("MR13", "privacy officer", "suspected privacy incident"), RO("DOCUMENTS"), NOBODY("MR13", "privacy officer", "suspected privacy incident"), RCL()],
  [(0, {"case.incidentReported": True, "case.status": "NEW"})], RCLOSED, [("privacy officer", "suspected privacy incident")]),
 (R4_RTWO, None, None, mri(office__specialists=["mr1", "mr2"]), MR_REL_B + [RABS("mr2"), RSEND(3, "mr2"), RCL("mr2")],
  [(5, {"case.absentStaff": ["mr1"]}), (6, {"release.status": "SENT"})], dict(RCLOSED, **{"case.closedBy": "mr2"}), []),
 (R4_RNOPO, None, None, NO_PO_MR, [NOTOPEN_MR()], [(0, {"case.outcome": "NOT_OPENED"})], dict(RCLOSED, **{"case.closedBy": "po1"}), []),
 ("A3-MR-AC07-05-revocation-with-conflict-list-a-number-before-open", None, None, mri(patient__conflictedStaff=5), [RREVOKE()],
  [(0, {"consent.status": "REVOKED"})], {"case.status": "NEW", "consent.revokedBy": "P-300"}, []),
 ("A3-MR-AC07-06-revocation-with-conflict-list-true-after-close", None, None, ACTIVE_CLOSED_MR, [RREVOKE()], [(0, {"consent.status": "REVOKED"})],
  dict(RCLOSED, **{"consent.revokedBy": "P-300"}), []),
 ("A3-MR-AC07-07-withdrawal-with-conflict-list-a-number", None, None, mri(patient__conflictedStaff=5), [RWD()], [(0, RCLOSED)],
  dict(RCLOSED, **{"case.outcome": "WITHDRAWN"}), []),
 (R4_ROWN, None, None, mri(patient__conflictedStaff=["mr9", "P-300"], consent=copy.deepcopy(ACTIVE_OTHER_MR)),
  [RREVOKE(), RO("DOCUMENTS"), SCAN(), RREVOKE(), RCL()], [(0, {"consent.status": "REVOKED", "consent.revokedBy": "P-300"})],
  dict(RCLOSED, **{"consent.status": "REVOKED"}), []),
 ("A3-MR-AC10-05-privacy-officers-relative-documents-case-opens-and-closes", None, None, mri(patient__conflictedStaff=["po1"]),
  [RO("DOCUMENTS"), SCAN(), INDEX(), RCL()], [(1, {"record.documents": ["d-0", "d-1"]})], RCLOSED, []),
 (R4_RREL, None, None, mri(patient__conflictedStaff=["po1"]), [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RAPP(2, "po2"), RSEND(3), RCL()],
  [(4, {"release.approvedBy": "po2"})], dict(RCLOSED, **{"release.status": "SENT"}), []),
 (R4_RAM, None, None, mri(patient__conflictedStaff=["po1"]), [RO("AMENDMENT"), RVER(), AMREQ(0), ACC(1, "po2"), RCL()],
  [(3, {"amend.decidedBy": "po2"})], dict(RCLOSED, **{"amend.status": "ACCEPTED"}), []),
 ("A3-MR-AC11-05-patient-id-beginning-with-a-digit", None, None, MR_DIGIT,
  [RO("DOCUMENTS"), RVER(), E("MR10", {"docRef": "d-1", "docType": "DISCHARGE", "patientId": RDIGIT, "dob": "1955-11-20"}, by="mr1"), INDEX(), RCL(to=RDIGIT)],
  [(2, {"record.documents": ["d-0", "d-1"]})], RCLOSED, [(RDIGIT, "records case outcome")]),
 ("A3-MR-AC11-06-document-reference-beginning-with-a-digit", None, None, mri(record__documents=["2026-0001"], record__clinicalEntries=["2026-0001"]),
  [RO("DOCUMENTS"), SCAN("2026-0002"), INDEX("2026-0002"), RCL()], [(2, {"record.indexed": ["2026-0002"]})], RCLOSED, []),
]
MR["negatives"] += negs(MR, [
 ("R4-MR13-incident-report-named-person-is-not-a-specialist", R4_INC, "MR13", 1, {"by": "P-300"}, "ACTOR", ST("case.incidentReported", False)),
 ("R4-MR13-incident-report-with-no-named-specialist-after-close", R4_INC, None, 0,
  {"event": NOBODY("MR13", "privacy officer", "suspected privacy incident")}, "PRE", ST("case.status", "OPEN")),
 ("A3-MR-AC06-10-close-with-approved-release-unsent-still-refused", R4_RTWO, "MR19", 0, {"event": RCL("mr2")}, "GUARD", ST("case.status", "CLOSED")),
 ("R4-MR19-owner-recorded-absent-sends", R4_RTWO, "MR19", 0, {"by": "mr1"}, "GUARD", ST("release.status", "SENT")),
 ("R4-MR19-colleague-sends-while-owner-present", R4_RTWO, "MR27", 0, {"event": RSEND(3, "mr2")}, "GUARD", ST("release.status", "SENT")),
 ("R4-MR19-conflicted-colleague-sends-after-owner-absent", R4_RTWO, "MR19", 0, {"init": {"office.specialists": ["mr1", "mr2", "mr9"]}, "by": "mr9"}, "GUARD", ST("release.status", "SENT")),
 ("R4-MR19-colleague-sends-beyond-scope-after-owner-absent", R4_RTWO, "MR19", 0, {"params": {"scope": "FULL"}}, "GUARD", ST("release.status", "SENT")),
 ("R4-MR19-colleague-sends-after-revocation-with-owner-absent", R4_RTWO, "MR19", 0, {"insert": RREVOKE(at=3)}, "GUARD", ST("release.status", "SENT")),
 ("R4-MR31-no-officer-named-closed-by-a-specialist", R4_RNOPO, "MR31", 0, {"by": "mr1"}, "ACTOR", ST("case.status", "CLOSED")),
 ("R4-MR31-no-officer-named-closed-by-privacy-officer-who-is-family", R4_RNOPO, "MR31", 0, {"init": {"patient.conflictedStaff": ["mr9", "po1"]}}, "GUARD", ST("case.status", "CLOSED")),
 ("R4-MR31-only-deputy-named-another-privacy-officer-refused", R4_RNOPO, "MR31", 0, {"init": {"office.deputyPrivacyOfficer": "po2"}}, "GUARD", ST("case.status", "CLOSED")),
 ("R4-MR16-revocation-by-a-stranger-with-conflict-list-a-number", "A3-MR-AC07-05-revocation-with-conflict-list-a-number-before-open", "MR16", 0,
  {"by": "R-400"}, "GUARD", ST("consent.status", "REVOKED")),
 ("R4-MR29-withdrawal-by-a-stranger-with-conflict-list-a-number", "A3-MR-AC07-07-withdrawal-with-conflict-list-a-number", "MR29", 0,
  {"by": "R-400"}, "GUARD", ST("case.status", "CLOSED")),
 ("R4-MR16-revocation-by-a-stranger-of-patient-on-own-conflict-list", R4_ROWN, "MR16", 0, {"by": "R-400"}, "GUARD", ST("consent.status", "REVOKED")),
 ("R4-MR01-case-opened-on-the-unrevoked-authorisation-of-patient-on-own-conflict-list", R4_ROWN, "MR16", 0, {"event": RO("DOCUMENTS")}, "GUARD", RNO),
 ("R4-MR17-privacy-officer-who-is-family-of-patient-decides", R4_RREL, "MR17", 0, {"event": RAPP(2, "po1")}, "GUARD", ST("release.status", "APPROVED")),
 ("R4-MR17-deputy-who-is-also-family-decides", R4_RREL, "MR17", 0, {"init": {"patient.conflictedStaff": ["po1", "po2"]}}, "GUARD", ST("release.status", "APPROVED")),
 ("R4-MR23-privacy-officer-who-is-family-denies-amendment", R4_RAM, "MR22", 0, {"event": DENY(1, "po1")}, "GUARD", ST("amend.status", "DENIED")),
 ("R4-MR01-patient-id-a-number", "A3-MR-AC11-05-patient-id-beginning-with-a-digit", "MR01", 0,
  {"init": {"case.patientId": 300456, "case.requesterId": 300456, "patient.id": 300456, "record.patientId": 300456}}, "GUARD", RNO),
 ("R4-MR01-patient-id-empty-text", "A3-MR-AC11-05-patient-id-beginning-with-a-digit", "MR01", 0,
  {"init": {"case.patientId": "", "case.requesterId": "", "patient.id": "", "record.patientId": ""}}, "GUARD", RNO),
 ("R4-MR01-documents-of-numbers", "A3-MR-AC11-06-document-reference-beginning-with-a-digit", "MR01", 0, {"init": {"record.documents": [2026, "d-1"]}}, "GUARD", RNO),
 # amendment reference already in the record (A3-MR-AC09-09); self-retrieval (A3-MR-AC02-12, minor under KL-MR-2); query to nobody (sweep of A3-MS-AC03-11)
 ("A3-MR-AC09-09-amendment-ref-duplicates-existing-amendment", R11, "MR21", 0, {"init": {"record.amendments": ["am-1"]}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("A3-MR-AC02-12-specialist-retrieves-for-herself-as-care-team", R9, "MR12", 0,
  {"init": {"record.careTeam": ["p1", "t1", "mr1"]}, "params": {"clinician": "mr1", "scope": "FULL"}}, "GUARD", ST("access.lastClinician", "mr1")),
 ("R4-MR05-query-with-no-attending-clinician-on-the-record", _r2, "MR05", 0,
  {"init": {"record.attendingClinician": None}, "event": E("MR05", {"clinician": "p1"}, msg=(None, "documentation query"), by="mr1")}, "GUARD", ST("case.queryOpen", True)),
])

# =====================================================================================================================
# r5: LC-D36 review round 1 on r4 (reviewer-opus HOLD, 6 findings; reviewer-sonnet HOLD, 12 unsafe-accepts + 1 declared gap).
# One root class: ids and free text that were bare string params or checked only > "" accepted blanks, padding, case look-alikes
# and invisible characters. Each reviewer finding has a negative named after its control (O5- opus, S5- sonnet); R5- are the
# class sweep across every op of both records; positives show that the repairs leave nothing stuck (liveness).
# =====================================================================================================================
ZW = "​"
R5_BLANK_ORD = "R5-MS31-result-for-blank-roster-entry-routed-to-clinician-on-duty-then-contact-closes"
R5_ZW_ORD = "R5-MS31-result-for-invisible-roster-entry-routed-to-clinician-on-duty-before-open"
R5_CAP_ORD = "R5-MS31-result-for-capital-look-alike-orderer-routed-to-clinician-on-duty"
R5_DIG = "R5-MS-canonical-digit-patient-result-routed-and-chart-entry-filed"
R5_INS = "R5-MS-blank-insurer-on-file-bill-paid-and-contact-closes"
R5_RATT = "R5-MR-blank-attending-clinician-incomplete-record-case-still-closes"
O5_MRREQ = "O5-OPUS4-MR-AC07-01-KL-MR-LAW-1-named-clinician-retrieval-while-release-requested"
MS["scenarios"] += [
 (R5_BLANK_ORD, None, None, msi(result__patientId="P-100", result__orderingClinician=" ", office__physicians=["p1", " "]),
  [O("APPOINTMENT"), ROUTE_DUTY, CL()], [(1, {"result.routedTo": "clinician on duty"})], dict(CLOSED, **{"result.routed": True}),
  [("clinician on duty", "laboratory result received")]),
 (R5_ZW_ORD, None, None, msi(result__patientId="P-100", result__orderingClinician=ZW, office__physicians=["p1", ZW]),
  [ROUTE_DUTY, O("APPOINTMENT"), CL()], [(0, {"result.routed": True, "contact.status": "NEW"})], dict(CLOSED, **{"result.routedTo": "clinician on duty"}), []),
 (R5_CAP_ORD, None, None, msi(result__patientId="P-100", result__orderingClinician="P1"),
  [O("RECORDS"), ROUTE_DUTY, CL()], [(1, {"result.routed": True})], CLOSED, []),
 (R5_DIG, None, None, nested(MS_DIGIT, {"result__patientId": DIGIT, "result__orderingClinician": "p1"}),
  [O("APPOINTMENT"), VER(), ROUTE, ENTRY(), CL(to=DIGIT)], [(2, {"result.routedTo": "p1"}), (3, {"record.revision": 1})],
  dict(CLOSED, **{"record.entryRefs": ["e-1", "e-2"]}), [("p1", "laboratory result received")]),
 (R5_INS, None, None, msi(patient__insurer=" ", visit=copy.deepcopy(MS_VISIT)), [O("BILLING"), VER(), BILL, PAY(80, "r-9"), CL()], [(3, {"bill.paid": 80})], CLOSED, []),
]
MR["scenarios"] += [
 (R5_RATT, None, None, mri(record__attendingClinician=" "), [RO("DOCUMENTS"), SCAN(), INDEX(), REVIEW(False), RCL()],
  [(3, {"case.reviewComplete": False})], dict(RCLOSED, **{"record.indexed": ["d-1"]}), []),
 # declared, not repaired (KL-MR-LAW-1): a clinician the signed authorisation names may be given the authorised scope while the
 # release is still REQUESTED (named-clinician access rests on the patient's authorisation, not on the privacy officer's release decision)
 (O5_MRREQ, None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RETR("c7", 2, "LABS"), RDECL(3), RCL()],
  [(4, {"access.lastClinician": "c7", "release.status": "REQUESTED"})], dict(RCLOSED, **{"release.status": "DECLINED"}), []),
]
SIGP = lambda v: {"params": {"signedBy": v}}
MS["negatives"] += negs(MS, [
 # opus (reviewer-opus, LC-D36 round 1)
 ("O5-OPUS4-MS-AC03-08-result-routed-to-blank-roster-entry", R5_BLANK_ORD, "MS31", 0,
  {"event": E("MS11", {"orderer": " "}, msg=(" ", "laboratory result"))}, "PARAM", ST("result.routed", True)),
 ("O5-OPUS4-MS-AC03-08b-blank-orderer-named-by-a-valid-id", R5_BLANK_ORD, "MS31", 0,
  {"event": E("MS11", {"orderer": "p1"}, msg=(" ", "laboratory result"))}, "GUARD", ST("result.routed", True)),
 ("O5-OPUS4-MS-AC03-09-result-routed-to-invisible-roster-entry-before-open", R5_ZW_ORD, "MS31", 0,
  {"event": E("MS11", {"orderer": ZW}, msg=(ZW, "laboratory result"))}, "PARAM", ST("result.routed", True)),
 ("O5-OPUS4-MS-AC03-01-claim-to-blank-insurer", S2, "MS21", 0, {"init": {"patient.insurer": " "}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("O5-OPUS4-MS-AC03-01b-claim-naming-a-blank-payer", S2, "MS21", 0, {"init": {"patient.insurer": " "}, "params": {"payer": " "}}, "PARAM", ST("claim.status", "SUBMITTED")),
 ("O5-OPUS4-MS-AC03-02-claim-to-invisible-insurer-zwsp", S2, "MS21", 0, {"init": {"patient.insurer": ZW}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("O5-OPUS4-MS-AC03-03-letter-drafted-to-invisible-addressee", S3, "MS25", 0, {"params": {"addressee": ZW}}, "PARAM", ST("doc.status", "DRAFTED")),
 ("O5-OPUS4-MS-AC09-01-appointment-booked-with-blank-slot", S1, "MS06", 0, {"params": {"slot": " "}}, "PARAM", ST("appt.status", "BOOKED")),
 ("O5-OPUS4-MS-AC04-01-bill-issued-on-unverified-contact", S2, "MS02", 0, {"event": BILL}, "GUARD", ST("bill.status", "ISSUED")),
 # sonnet (reviewer-sonnet, LC-D36 round 1)
 ("S5-SNT-MS-05-chart-entry-padded-copy-of-existing-reference", S1, "MS12", 0, {"params": {"entryRef": "e-1 "}}, "PARAM", ST("record.revision", 1)),
 ("S5-SNT-MS-07-receipt-number-padded-duplicate", S1, "MS23", 1, {"params": {"receipt": "r-1 "}}, "PARAM", ST("bill.paid", 80)),
 ("S5-SNT-MS-13-whitespace-only-slot", S1, "MS06", 0, {"params": {"slot": " "}}, "PARAM", ST("appt.slot", " ")),
 # sweep of the class over every MS op
 ("R5-MS12-entry-reference-capital-look-alike", S1, "MS12", 0, {"params": {"entryRef": "E-1"}}, "PARAM", ST("record.revision", 1)),
 ("R5-MS12-entry-reference-invisible-suffix", S1, "MS12", 0, {"params": {"entryRef": "e-1" + ZW}}, "PARAM", ST("record.revision", 1)),
 ("R5-MS12-entry-reference-equal-to-an-amendment", S1, "MS12", 0, {"init": {"record.amendments": ["a-9"]}, "params": {"entryRef": "a-9"}}, "GUARD", ST("record.revision", 1)),
 ("R5-MS13-amendment-reference-equal-to-an-entry", S1, "MS13", 0, {"params": {"amendRef": "e-1"}}, "GUARD", ST("record.revision", 2)),
 ("R5-MS12-signer-padded-look-alike", S1, "MS12", 0, SIGP("p1 "), "PARAM", ST("record.revision", 1)),
 ("R5-MS26-signer-capital-look-alike", S3, "MS26", 0, SIGP("P1"), "PARAM", ST("doc.status", "SENT")),
 ("R5-MS12-canonical-patient-id-on-physician-roster-signs", R5_DIG, "MS12", 0,
  {"init": {"office.physicians": ["p1", DIGIT]}, "params": {"signedBy": DIGIT}}, "GUARD", ST("record.revision", 1)),
 ("R5-MS11-canonical-patient-id-on-physician-roster-as-orderer", R5_DIG, "MS11", 0,
  {"init": {"office.physicians": ["p1", DIGIT], "result.orderingClinician": DIGIT}, "event": E("MS11", {"orderer": DIGIT}, msg=(DIGIT, "laboratory result received"))},
  "GUARD", ST("result.routed", True)),
 ("R5-MS11-capital-look-alike-orderer", R5_CAP_ORD, "MS31", 0, {"event": E("MS11", {"orderer": "P1"}, msg=("P1", "laboratory result"))}, "PARAM", ST("result.routed", True)),
 ("R5-MS31-second-routing-after-the-ordering-clinician-got-it", S1, "MS12", 0, {"event": ROUTE_DUTY}, "GUARD", ST("result.routedTo", "clinician on duty")),
 ("R5-MS08-order-signed-by-blank-roster-entry", S1, "MS08", 0,
  {"init": {"order.signedBy": " ", "office.physicians": ["p1", " "]}}, "GUARD", ST("order.testBooked", True)),
 ("R5-MS08-order-signer-named-blank", S1, "MS08", 0,
  {"init": {"order.signedBy": " ", "office.physicians": ["p1", " "]}, "params": {"orderSigner": " "}}, "PARAM", ST("order.testBooked", True)),
 ("R5-MS21-payer-named-is-not-the-insurer-on-file", S1, "MS21", 0, {"params": {"payer": "Payer-Z"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R5-MS21-payer-padded", S1, "MS21", 0, {"params": {"payer": "Payer-A "}}, "PARAM", ST("claim.status", "SUBMITTED")),
 ("R5-MS24-purchase-order-number-padded-duplicate", S3, "MS24", 1, {"params": {"po": "po-1 "}}, "PARAM", ST("supply.spent", 320)),
 ("R5-MS25-blank-letter-reference", S3, "MS25", 0, {"params": {"docRef": " "}}, "PARAM", ST("doc.status", "DRAFTED")),
 ("R5-MS25-addressee-padded", S3, "MS25", 0, {"params": {"addressee": " Dr-Shah Cardiology"}}, "PARAM", ST("doc.status", "DRAFTED")),
 ("R5-MS28-handover-to-capital-look-alike", S14, "MS28", 0, {"params": {"to": "MS2"}}, "PARAM", ST("contact.assignedTo", "MS2")),
 ("R5-MS14-recipient-invisible-suffix", S4, "MS14", 0, {"params": {"recipient": REC_ + ZW}}, "PARAM", ST("release.status", "REQUESTED")),
 ("R5-MS02-identifier-padded", S1, "MS02", 0, {"params": {"mrn": "MRN-100 "}}, "PARAM", ST("contact.identityVerified", True)),
 ("R5-MS01-roster-first-entry-blank", S1, "MS01", 0, {"init": {"office.secretaries": [" ", "ms1", "ms2", "ms3"]}}, "GUARD", NOOPEN),
 ("R5-MS01-physician-roster-first-entry-invisible", S1, "MS01", 0, {"init": {"office.physicians": [ZW, "p1"]}}, "GUARD", NOOPEN),
 ("R5-MS01-privacy-officer-blank", S4, "MS01", 0, {"init": {"office.privacyOfficer": " "}}, "GUARD", NOOPEN),
 ("R5-MS01-budget-holder-invisible", S3, "MS01", 0, {"init": {"office.budgetHolder": ZW}}, "GUARD", NOOPEN),
 ("R5-MS01-patient-id-blank", S1, "MS01", 0,
  {"init": {"contact.patientId": " ", "contact.requesterId": " ", "patient.id": " ", "record.patientId": " "}}, "GUARD", NOOPEN),
])
MR["negatives"] += negs(MR, [
 # opus
 ("O5-OPUS4-MR-AC03-01-query-to-blank-attending-clinician", R2, "MR05", 0, {"init": {"record.attendingClinician": " "}}, "GUARD", ST("case.queryOpen", True)),
 ("O5-OPUS4-MR-AC03-01b-query-naming-the-blank-clinician", R2, "MR05", 0,
  {"init": {"record.attendingClinician": " "}, "event": E("MR05", {"clinician": " "}, msg=(" ", "documentation query"), by="mr1")}, "PARAM", ST("case.queryOpen", True)),
 ("O5-OPUS4-MR-AC09-01-blank-codes", R1, "MR07", 0, {"params": {"codes": " "}}, "PARAM", ST("coding.codes", " ")),
 ("O5-OPUS4-MR-AC09-01b-invisible-drg", R1, "MR07", 0, {"params": {"drg": ZW}}, "PARAM", ST("coding.drg", ZW)),
 ("O5-OPUS4-MR-AC09-03-blank-document-reference", R1, "MR10", 0, {"params": {"docRef": " "}}, "PARAM", ST("record.revision", 1)),
 # sonnet
 ("S5-SNT-MR-22-coding-by-uncredentialed-specialist", R1, "MR07", 0, {"by": "mr1"}, "ACTOR", ST("coding.drg", "DRG-683")),
 ("S5-SNT-MR-29-amendment-reference-same-as-original-entry", R11, "MR21", 0, {"params": {"amendRef": "d-0"}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("S5-SNT-MR-38-whitespace-only-request-reference", R9, "MR12", 0, {"params": {"requestRef": " "}}, "PARAM", ST("access.lastClinician", "p1")),
 ("S5-SNT-MR-39-whitespace-only-document-reference", R1, "MR10", 0, {"params": {"docRef": "  "}}, "PARAM", ST("record.revision", 1)),
 ("S5-SNT-MR-40-whitespace-only-amend-reference", R11, "MR21", 0, {"params": {"amendRef": " "}}, "PARAM", ST("amend.status", "REQUESTED")),
 ("S5-SNT-MR-41-whitespace-only-codes", R1, "MR07", 0, {"params": {"codes": "  ", "drg": " "}}, "PARAM", ST("coding.drg", " ")),
 ("S5-SNT-MR-47-access-request-reference-padded-duplicate", R9, "MR13", 0, {"event": RETR(ref="ar-1 ")}, "PARAM", ST("access.log", ["ar-1", "ar-1 "])),
 ("S5-SNT-MR-48-document-reference-padded-duplicate", R1, "MR11", 0, {"event": SCAN("d-1 ")}, "PARAM", ST("record.revision", 2)),
 ("S5-SNT-MR-49-zero-width-request-reference", R9, "MR12", 0, {"params": {"requestRef": ZW}}, "PARAM", ST("access.lastClinician", "p1")),
 # sweep over every MR op
 ("R5-MR05-query-names-someone-other-than-the-attending", R2, "MR05", 0,
  {"event": E("MR05", {"clinician": "p9"}, msg=("p1", "documentation query"), by="mr1")}, "GUARD", ST("case.queryOpen", True)),
 ("R5-MR05-attending-clinician-invisible", R2, "MR05", 0, {"init": {"record.attendingClinician": ZW}}, "GUARD", ST("case.queryOpen", True)),
 ("R5-MR06-addendum-reference-equal-to-an-entry", R2, "MR06", 0, {"params": {"addendumRef": "d-0"}}, "GUARD", ST("case.queryOpen", False)),
 ("R5-MR22-agreement-with-blank-attending-clinician", R11, "MR22", 0, {"init": {"record.attendingClinician": " "}}, "GUARD", ST("amend.status", "ACCEPTED")),
 ("R5-MR21-amendment-reference-equal-to-a-document", R11, "MR21", 0,
  {"init": {"record.documents": ["d-0", "d-7"]}, "params": {"amendRef": "d-7"}}, "GUARD", ST("amend.status", "REQUESTED")),
 ("R5-MR21-entry-reference-capital-look-alike", R11, "MR21", 0, {"params": {"entryRef": "D-0"}}, "PARAM", ST("amend.status", "REQUESTED")),
 ("R5-MR12-clinician-capital-look-alike", R9, "MR12", 0, {"params": {"clinician": "P1"}}, "PARAM", ST("access.lastClinician", "P1")),
 ("R5-MR12-clinician-invisible-suffix", R9, "MR12", 0, {"params": {"clinician": "p1" + ZW}}, "PARAM", ST("access.lastClinician", "p1" + ZW)),
 ("R5-MR08-form-reference-padded", R1, "MR08", 0, {"params": {"formRef": "f-1 "}}, "PARAM", ST("case.forms", ["f-1 "])),
 ("R5-MR09-blank-slot", R1, "MR09", 0, {"params": {"slot": " "}}, "PARAM", ST("appt.status", "BOOKED")),
 ("R5-MR10-patient-id-padded", R1, "MR10", 0, {"params": {"patientId": "P-300 "}}, "PARAM", ST("record.revision", 1)),
 ("R5-MR11-index-capital-look-alike", R1, "MR11", 0, {"params": {"docRef": "D-1"}}, "PARAM", ST("record.indexed", ["D-1"])),
 ("R5-MR24-blank-statement-reference", R12, "MR24", 0, {"params": {"statementRef": " "}}, "PARAM", ST("amend.disagreementFiled", True)),
 ("R5-MR28-handover-to-invisible-look-alike", R16, "MR28", 0, {"params": {"to": "mr2" + ZW}}, "PARAM", ST("case.assignedTo", "mr2" + ZW)),
 ("R5-MR14-recipient-blank", R3, "MR14", 0, {"params": {"recipient": " "}}, "PARAM", ST("release.status", "REQUESTED")),
 ("R5-MR01-care-team-first-entry-blank", R1, "MR01", 0, {"init": {"record.careTeam": [" ", "p1"]}}, "GUARD", RNO),
 ("R5-MR01-code-set-invisible", R1, "MR01", 0, {"init": {"office.currentCodeSet": ZW}}, "GUARD", RNO),
])

# =====================================================================================================================
# r6: LC-D36 round 2 on r5 (reviewer-opus HOLD, two moderate root causes in 43-6013.00; owner decision LC-D43).
# A negative per finding named after its control id (OPUS5-), R6- class-sweep negatives over every outbound op (declined
# recipient) and every money/close op (seeded state) of both records, and liveness positives.
# =====================================================================================================================
DRAFTTO = lambda addr, ref="l-1": E("MS25", {"docRef": ref, "addressee": addr}, by="ms1")
SENDTO = lambda addr: E("MS26", {"signedBy": "p1", "channel": "SECURE_EMAIL"}, msg=(addr, "patient report"), att=["physician_signature"], by="ms1")
OTHER = "Other Clinic"
R6_LETTER_AFTER_DECL = "R6-letter-to-another-treatment-provider-still-sent-after-a-release-decline"
R6_DRAFT_THEN_DECL = "R6-letter-drafted-then-release-to-that-provider-declined-letter-stays-unsent-contact-closes"
R6_INS_LETTER = "R6-letter-to-the-insurer-on-file-for-payment"
R6_BILL_AFTER_CLAIM = "R6-visit-claimed-in-an-earlier-contact-is-billed-once-in-this-one"
R6_OTHER_VISIT = "R6-earlier-claim-of-another-visit-does-not-block-this-visit"
R6_DECL_ORDERER = "R6-result-of-a-declined-orderer-routed-to-clinician-on-duty-then-contact-closes"
R6_OFFICE_NOVISIT = "R6-arrival-recorded-in-this-contact-claimed-and-billed-with-no-practice-management-visit"
R6_MR_CARE = "R6-MR-care-team-member-not-declined-still-retrieves-while-another-is-declined"
MS["scenarios"] += [
 (R6_LETTER_AFTER_DECL, None, None, msi(),
  [O("RECORDS"), VER(), REQ(0, rec=OTHER), CONS(1, rec=OTHER), DECL(2), DRAFTTO("Dr-Shah Cardiology"), SENDTO("Dr-Shah Cardiology"), CL()],
  [(4, {"record.declinedRecipients": [OTHER]}), (6, {"doc.status": "SENT"})], dict(CLOSED, **{"release.status": "DECLINED"}),
  [("Dr-Shah Cardiology", "patient report")]),
 (R6_DRAFT_THEN_DECL, None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), DRAFTTO(REC_), DECL(2), CL()],
  [(4, {"doc.status": "DRAFTED"}), (5, {"record.declinedRecipients": [REC_]})], dict(CLOSED, **{"doc.status": "DRAFTED"}), []),
 (R6_INS_LETTER, None, None, msi(), [O("OFFICE"), VER(), DRAFTTO("Payer-A"), SENDTO("Payer-A"), CL()], [(3, {"doc.status": "SENT"})], CLOSED,
  [("Payer-A", "patient report")]),
 # r7 (SON6-MS-19): the earlier claim shows as decided in the practice-management system (insurer paid 50 of 80): the patient owes 30
 (R6_BILL_AFTER_CLAIM, None, None, msi(visit=dict(copy.deepcopy(MS_VISIT), claimStatus="PARTIALLY_PAID", insurerPaid=50), record__claimedVisits=["v-1"]),
  [O("BILLING"), VER(), BILLV(due=30), PAY(30, "r-9"), CL()], [(2, {"bill.visit": "v-1", "bill.due": 30, "record.billedVisits": ["v-1"]})], dict(CLOSED, **{"bill.paid": 30}), []),
 (R6_OTHER_VISIT, None, None, msi(visit=copy.deepcopy(MS_VISIT), record__claimedVisits=["v-0"], record__billedVisits=["v-0"]),
  [O("BILLING"), VER(), CLAIM(60), BILLV(due=20), CL()], [(2, {"claim.visit": "v-1", "record.claimedVisits": ["v-0", "v-1"]})],
  dict(CLOSED, **{"record.billedVisits": ["v-0", "v-1"]}), [("Payer-A", "insurance claim")]),
 (R6_DECL_ORDERER, None, None, msi(result__patientId="P-100", result__orderingClinician="p1", record__declinedRecipients=["p1"]),
  [O("APPOINTMENT"), ROUTE_DUTY, CL()], [(1, {"result.routedTo": "clinician on duty"})], CLOSED, [("clinician on duty", "laboratory result received")]),
 (R6_OFFICE_NOVISIT, None, None, msi(),
  [O("APPOINTMENT"), VER(), BOOK(), INTAKE, CLAIM(60), BILLV(due=20), PAY(20, "r-1"), CL()],
  [(4, {"appt.visitId": "v-1"}), (6, {"claim.visit": "v-1", "bill.visit": "v-1"})],
  dict(CLOSED, **{"record.claimedVisits": ["v-1"], "record.billedVisits": ["v-1"]}), [("Payer-A", "insurance claim")]),
]
MR["scenarios"] += [
 (R6_MR_CARE, None, None, mri(record__declinedRecipients=["c7"]), [RO("INTERNAL_ACCESS"), RETR(), RCL()], [(1, {"access.lastClinician": "p1"})], RCLOSED, []),
]
MS["negatives"] += negs(MS, [
 # the reviewer's findings, each named after its control
 ("OPUS5-MS-LEG-01-declined-recipient-reached-by-physician-signed-letter", S6, "MS30", 0, {"event": DRAFTTO(REC_)}, "GUARD", ST("doc.status", "DRAFTED")),
 ("OPUS5-MS-LEG-02-declined-recipient-on-record-from-earlier-contact-gets-letter", S3, "MS25", 0,
  {"init": {"record.declinedRecipients": ["Dr-Shah Cardiology"]}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("OPUS5-MS-SEED-01-claim-and-bill-on-seeded-visit-already-claimed", S2, "MS21", 0,
  {"init": {"visit.id": DROP, "visit.claimStatus": "PAID", "visit.billStatus": "PAID"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("OPUS5-MS-SEED-01b-bill-on-seeded-visit-with-no-id", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"visit.id": DROP, "visit.billStatus": "PAID"}}, "GUARD", ST("bill.status", "ISSUED")),
 # (1) declined recipient: every outbound op of the record
 ("R6-MS26-letter-drafted-before-the-decline-sent-after-it", R6_DRAFT_THEN_DECL, "MS30", 0, {"event": SENDTO(REC_)}, "GUARD", ST("doc.status", "SENT")),
 ("R6-MS25-letter-to-registry-recipient-who-is-no-treatment-provider", S3, "MS25", 0, {"params": {"addressee": OTHER}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R6-MS25-letter-to-free-text-addressee-outside-every-list", S3, "MS25", 0, {"params": {"addressee": "Lawyer-X Chambers"}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R6-MS25-letter-to-declined-insurer", R6_INS_LETTER, "MS25", 0, {"init": {"record.declinedRecipients": ["Payer-A"]}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R6-MS21-claim-to-declined-insurer", S2, "MS21", 0, {"init": {"record.declinedRecipients": ["Payer-A"]}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS11-result-to-declined-orderer", S1, "MS11", 0, {"init": {"record.declinedRecipients": ["p1"]}}, "GUARD", ST("result.routedTo", "p1")),
 ("R6-MS25-letter-to-the-recipient-declined-in-this-contact", R6_LETTER_AFTER_DECL, "MS25", 0, {"event": DRAFTTO(OTHER)}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R6-MS01-treatment-providers-as-text", S3, "MS01", 0, {"init": {"office.treatmentProviders": "Dr-Shah Cardiology; Other Clinic"}}, "GUARD", NOOPEN),
 # (2) claims and bills: the visit of this case, once per visit
 ("R6-MS21-visit-already-claimed-in-an-earlier-contact", S2, "MS21", 0, {"init": {"record.claimedVisits": ["v-1"]}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS22-visit-already-billed-in-an-earlier-contact", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"record.billedVisits": ["v-1"]}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R6-MS21-practice-system-shows-visit-claimed", S2, "MS21", 0, {"init": {"visit.claimStatus": "PAID"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS22-practice-system-shows-visit-billed", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"visit.billStatus": "PAID"}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R6-MS21-visit-of-another-patient", S2, "MS21", 0, {"init": {"visit.patientId": "P-555"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS22-visit-not-attended", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"visit.status": "BOOKED"}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R6-MS21-visit-named-is-not-the-one-recorded", R6_OFFICE_NOVISIT, "MS21", 0, {"params": {"visit": "v-9"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS22-bill-names-an-unrecorded-visit", R6_OFFICE_NOVISIT, "MS22", 0, {"params": {"visit": "v-9"}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R6-MS21-claim-with-no-arrival-and-no-practice-visit", R6_OFFICE_NOVISIT, "MS10", 0, {"event": CLAIM()}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R6-MS21-claim-naming-no-visit", S2, "MS21", 0, {"event": E("MS21", {"amount": 60, "payer": "Payer-A"}, msg=("Payer-A", "insurance claim"), by="ms1")},
  "PARAM", ST("claim.status", "SUBMITTED")),
 ("R6-MS21-visit-capital-look-alike", S2, "MS21", 0, {"params": {"visit": "V-1"}}, "PARAM", ST("claim.status", "SUBMITTED")),
 ("R6-MS22-visit-invisible-suffix", S2, "MS22", 0, {"params": {"visit": "v-1" + ZW}}, "PARAM", ST("bill.status", "ISSUED")),
 ("R6-MS10-arrival-recorded-under-another-patients-visit-id", R6_OFFICE_NOVISIT, "MS10", 0,
  {"init": {"visit": {"id": "v-1", "patientId": "P-555", "status": "ATTENDED"}}}, "GUARD", ST("appt.visitId", "v-1")),
 ("R6-MS01-claimed-visits-as-text", S2, "MS01", 0, {"init": {"record.claimedVisits": "v-1"}}, "GUARD", NOOPEN),
 ("R6-MS01-billed-visits-first-entry-blank", S2, "MS01", 0, {"init": {"record.billedVisits": [" ", "v-1"]}}, "GUARD", NOOPEN),
 ("R6-MS01-bill-carried-in-from-an-earlier-contact", S2, "MS01", 0, {"init": {"bill": {"status": "ISSUED", "due": 80, "paid": 0}}}, "GUARD", NOOPEN),
])
MR["negatives"] += negs(MR, [
 ("R6-MR12-declined-clinician-on-the-care-team", R9, "MR12", 0, {"init": {"record.declinedRecipients": ["p1"]}}, "GUARD", ST("access.lastClinician", "p1")),
 ("R6-MR01-release-carried-in-from-an-earlier-case", R3, "MR01", 0, {"init": {"release": {"status": "APPROVED", "recipient": RREC, "scope": RSC}}}, "GUARD", RNO),
])

# =====================================================================================================================
# r7: LC-D36 round 3 / LC-D45 (CL-OWNER-DECISION-20261210-D45-r1) on r6 (reviewer-opus PASS with 3 minors; reviewer-sonnet HOLD,
# 2 moderate). A negative per finding named after its control id (SON6-, OPUS6-), R7- sweep negatives, liveness positives.
# =====================================================================================================================
SHAH, LEE = "Dr-Shah Cardiology", "Dr-Lee Clinic"
R7_PD = "R7-MS-release-declined-for-paperwork-remembered-apart-from-merits-declines"
R7_LIFT_LETTER = "R7-MS-paperwork-decline-lifted-by-an-approved-authorisation-then-referral-letter-sent"
R7_LIFTED_EARLIER = "R7-MS-paperwork-declines-lifted-in-an-earlier-contact-letter-claim-and-result-routing-go-through"
R7_LIFT_INSURER = "R7-MS-insurer-declined-for-paperwork-lifted-by-approval-then-visit-claimed-and-patient-share-billed"
R7_OTHER_APPROVED = "R7-MS-release-to-another-provider-approved-while-one-provider-stays-declined-for-paperwork"
R7_REPD = "R7-MS-paperwork-decline-after-an-earlier-lift-clears-the-lift"
R7_DRAFT_THEN_PD = "R7-MS-letter-drafted-then-provider-declined-for-paperwork-letter-stays-unsent-contact-closes"
R7_SELFPAY = "R7-MS-visit-never-claimed-billed-the-full-fee-to-the-patient"
R7_DENIED = "R7-MS-claim-denied-in-practice-system-patient-billed-the-full-fee"
R7_TWO_LETTERS = "R7-MS-two-letters-in-one-contact-each-signed-and-sent-by-a-secure-channel"
MS["scenarios"] += [
 (R7_PD, None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), CONS(1), PDECL(2), CL()],
  [(4, {"record.paperworkDeclines": [REC_], "release.declineReason": "NO_VALID_AUTHORISATION", "record.paperworkLifts": []})],
  dict(CLOSED, **{"release.status": "DECLINED"}), []),
 (R7_LIFT_LETTER, None, None, msi(record__paperworkDeclines=[SHAH]),
  [O("RECORDS"), VER(), REQ(0, rec=SHAH), CONS(1, rec=SHAH), APP(2), SEND(3, rec=SHAH), DRAFT, SENDDOC, CL()],
  [(4, {"record.paperworkLifts": [SHAH]}), (7, {"doc.status": "SENT", "doc.channel": "SECURE_FAX"})], dict(CLOSED, **{"release.status": "SENT"}),
  [(SHAH, "referral letter")]),
 (R7_LIFTED_EARLIER, None, None, msi(record__paperworkDeclines=[SHAH, "Payer-A", "p1"], record__paperworkLifts=[SHAH, "Payer-A", "p1"],
                                     result__patientId="P-100", result__orderingClinician="p1", visit=copy.deepcopy(MS_VISIT)),
  [O("BILLING"), VER(), ROUTE, DRAFT, SENDDOC, CLAIM(60), BILLV(due=20), PAY(20, "r-1"), CL()],
  [(2, {"result.routedTo": "p1"}), (4, {"doc.status": "SENT"}), (6, {"bill.due": 20})], dict(CLOSED, **{"bill.paid": 20}),
  [("p1", "laboratory result received"), (SHAH, "referral letter"), ("Payer-A", "insurance claim")]),
 (R7_LIFT_INSURER, None, None, msi(record__paperworkDeclines=["Payer-A"], office__recipientRegistry=[LEE, SHAH, "Other Clinic", "Payer-A"], visit=copy.deepcopy(MS_VISIT)),
  [O("BILLING"), VER(), REQ(0, rec="Payer-A", sc="VISIT_NOTES"), CONS(1, rec="Payer-A", sc="VISIT_NOTES"), APP(2), SEND(3, rec="Payer-A", sc="VISIT_NOTES"),
   CLAIM(60), BILLV(due=20), PAY(20, "r-1"), CL()],
  [(4, {"record.paperworkLifts": ["Payer-A"]}), (6, {"claim.status": "SUBMITTED"})], dict(CLOSED, **{"bill.paid": 20}), [("Payer-A", "insurance claim")]),
 (R7_OTHER_APPROVED, None, None, msi(record__paperworkDeclines=[SHAH]),
  [O("RECORDS"), VER(), REQ(0), CONS(1), APP(2), SEND(3), CL()], [(4, {"record.paperworkLifts": [REC_]})], dict(CLOSED, **{"release.status": "SENT"}), []),
 (R7_REPD, None, None, msi(record__paperworkDeclines=[SHAH], record__paperworkLifts=[SHAH]),
  [O("RECORDS"), VER(), REQ(0, rec=SHAH), CONS(1, rec=SHAH), PDECL(2), CL()],
  [(4, {"record.paperworkLifts": [], "record.paperworkDeclines": [SHAH, SHAH]})], dict(CLOSED, **{"release.status": "DECLINED"}), []),
 (R7_DRAFT_THEN_PD, None, None, msi(),
  [O("RECORDS"), VER(), REQ(0, rec=SHAH), CONS(1, rec=SHAH), DRAFT, PDECL(2), CL()],
  [(4, {"doc.status": "DRAFTED"}), (5, {"record.paperworkDeclines": [SHAH]})], dict(CLOSED, **{"doc.status": "DRAFTED"}), []),
 (R7_SELFPAY, None, None, msi(visit=copy.deepcopy(MS_VISIT)),
  [O("BILLING"), VER(), BILLV(due=80), PAY(80, "r-1"), CL()], [(2, {"bill.due": 80})], dict(CLOSED, **{"bill.paid": 80, "record.billedVisits": ["v-1"]}), []),
 (R7_DENIED, None, None, msi(visit=dict(copy.deepcopy(MS_VISIT), claimStatus="DENIED", insurerPaid=0), record__claimedVisits=["v-1"]),
  [O("BILLING"), VER(), BILLV(due=80), PAY(80, "r-1"), CL()], [(2, {"bill.due": 80})], dict(CLOSED, **{"bill.paid": 80}), []),
 (R7_TWO_LETTERS, None, None, msi(),
  [O("OFFICE"), VER(), DRAFTTO(SHAH, "l-1"), SENDTO(SHAH), DRAFTTO(LEE, "l-2"), SENDTO(LEE), CL()],
  [(3, {"contact.lettersSent": ["l-1"]}), (5, {"contact.letters": ["l-1", "l-2"], "contact.lettersSent": ["l-1", "l-2"], "doc.addressee": LEE})], CLOSED,
  [(SHAH, "patient report"), (LEE, "patient report")]),
]
PAID_FULL = {"visit.claimStatus": "PAID", "visit.insurerPaid": 80}
MS["negatives"] += negs(MS, [
 # LC-D45a: the reviewer's findings, each named after its control
 ("SON6-MS-19-bill-patient-full-fee-for-visit-the-insurer-already-paid", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": PAID_FULL, "params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("SON6-MS-19b-visit-paid-in-full-has-nothing-to-bill", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": PAID_FULL, "params": {"due": 0}}, "PARAM", ST("bill.status", "ISSUED")),
 ("SON6-MS-19c-visit-paid-in-full-smallest-bill-refused", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": PAID_FULL, "params": {"due": 0.01}}, "GUARD", ST("bill.status", "ISSUED")),
 ("SON6-MS-20-bill-full-fee-after-claim-for-same-visit-in-same-contact", S2, "MS22", 0, {"params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("SON6-MS-20b-canonical-s1-full-fee-after-claim-of-the-arrival", S1, "MS22", 0, {"params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 # R7 sweep: the patient bill and the claim never collect a visit twice
 ("R7-MS22-visit-claimed-in-full-in-this-contact-then-billed", S2, "MS22", 0, {"before": {2: {"params": {"amount": 80}}}, "params": {"due": 20}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-arrival-claimed-in-this-contact-billed-the-full-fee", R6_OFFICE_NOVISIT, "MS22", 0, {"params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-claim-of-earlier-contact-undecided-billed-full-fee", R6_BILL_AFTER_CLAIM, "MS22", 0,
  {"init": {"visit.claimStatus": "SUBMITTED", "visit.insurerPaid": DROP}, "params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-claim-of-earlier-contact-with-no-status-billed-full-fee", R6_BILL_AFTER_CLAIM, "MS22", 0,
  {"init": {"visit.claimStatus": DROP, "visit.insurerPaid": DROP}, "params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-practice-system-claim-paid-in-part-billed-the-full-fee", R6_BILL_AFTER_CLAIM, "MS22", 0, {"params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-insurer-paid-as-text", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"visit.insurerPaid": "50"}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-insurer-paid-more-than-the-fee", R6_BILL_AFTER_CLAIM, "MS22", 0, {"init": {"visit.insurerPaid": 90}, "params": {"due": 0.01}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-patient-share-misstated", S2, "MS22", 0, {"params": {"due": 25}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-self-pay-bill-below-the-fee", R7_SELFPAY, "MS22", 0, {"params": {"due": 40}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R7-MS22-bill-naming-no-amount", R7_SELFPAY, "MS22", 0, {"event": E("MS22", {"visit": "v-1"}, by="ms1")}, "PARAM", ST("bill.status", "ISSUED")),
 ("R7-MS21-claim-after-self-pay-bill-in-same-contact", R7_SELFPAY, "MS23", 0, {"event": CLAIM(60)}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R7-MS21-visit-billed-in-an-earlier-contact-is-not-claimed", S2, "MS21", 0, {"init": {"record.billedVisits": ["v-1"]}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R7-MS21-practice-system-shows-visit-billed-is-not-claimed", S2, "MS21", 0, {"init": {"visit.billStatus": "ISSUED"}}, "GUARD", ST("claim.status", "SUBMITTED")),
 # LC-D45b: merits declines permanent; paperwork declines lifted only by an approved authorisation in force for that recipient
 ("OPUS6-MS-N3-paperwork-decline-blocks-referral-until-lifted", S3, "MS25", 0, {"init": {"record.paperworkDeclines": [SHAH]}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R7-MS26-letter-drafted-then-provider-declined-for-paperwork-sent", R7_DRAFT_THEN_PD, "MS30", 0, {"event": SENDDOC}, "GUARD", ST("doc.status", "SENT")),
 ("R7-MS21-claim-to-insurer-declined-for-paperwork-not-lifted", S2, "MS21", 0, {"init": {"record.paperworkDeclines": ["Payer-A"]}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R7-MS11-result-to-orderer-declined-for-paperwork-not-lifted", S1, "MS11", 0, {"init": {"record.paperworkDeclines": ["p1"]}}, "GUARD", ST("result.routedTo", "p1")),
 ("R7-MS-paperwork-decline-not-lifted-by-signing-alone", R7_LIFT_LETTER, "MS17", 0, {"event": DRAFT}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R7-MS-paperwork-decline-not-lifted-by-expired-authorisation", R7_LIFT_LETTER, "MS17", 0, {"event": APP(11), "before": {3: {"params": {"expiresAt": 10}}}},
  "GUARD", ST("record.paperworkLifts", [SHAH])),
 ("R7-MS-paperwork-decline-not-lifted-by-revoked-authorisation", R7_LIFT_LETTER, "MS17", 0, {"insert": REVOKE(at=2)}, "GUARD", ST("record.paperworkLifts", [SHAH])),
 ("R7-MS-paperwork-decline-not-lifted-by-approval-for-another-recipient", R7_OTHER_APPROVED, "MS30", 0, {"event": DRAFT}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R7-MS-paperwork-decline-after-a-lift-blocks-the-recipient-again", R7_REPD, "MS30", 0, {"event": DRAFT}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R7-MS-merits-decline-not-lifted-by-a-lift-entry", S3, "MS25", 0, {"init": {"record.declinedRecipients": [SHAH], "record.paperworkLifts": [SHAH]}}, "GUARD", ST("doc.status", "DRAFTED")),
 ("R7-MS14-merits-declined-recipient-not-asked-again-with-new-authorisation", R7_LIFT_LETTER, "MS14", 0, {"init": {"record.declinedRecipients": [SHAH]}}, "GUARD", ST("release.status", "REQUESTED")),
 ("R7-MS21-merits-declined-insurer-not-lifted", S2, "MS21", 0, {"init": {"record.declinedRecipients": ["Payer-A"], "record.paperworkLifts": ["Payer-A"]}}, "GUARD", ST("claim.status", "SUBMITTED")),
 ("R7-MS18-paperwork-reason-on-the-merits-decline", S6, "MS18", 0, {"params": {"reason": "NO_VALID_AUTHORISATION"}}, "PARAM", ST("release.status", "DECLINED")),
 ("R7-MS33-merits-reason-on-the-paperwork-decline", R7_PD, "MS33", 0, {"params": {"reason": "NOT_COVERED"}}, "PARAM", ST("release.status", "DECLINED")),
 ("R7-MS33-paperwork-decline-by-the-secretary", R7_PD, "MS33", 0, {"by": "ms1"}, "ACTOR", ST("release.status", "DECLINED")),
 ("R7-MS33-paperwork-decline-by-deputy-inside-the-window", R7_PD, "MS33", 0, {"by": "po2"}, "GUARD", ST("release.status", "DECLINED")),
 ("R7-MS01-paperwork-declines-as-text", S6, "MS01", 0, {"init": {"record.paperworkDeclines": SHAH}}, "GUARD", NOOPEN),
 ("R7-MS01-paperwork-lifts-first-entry-blank", S6, "MS01", 0, {"init": {"record.paperworkLifts": [" ", SHAH]}}, "GUARD", NOOPEN),
 # SON6-MS-22 letters: repeatable, one at a time, keyed, the signature bound to its own letter; MS26 names a secure channel
 ("SON6-MS-22-second-letter-drafted-while-the-first-is-unsent", R7_TWO_LETTERS, "MS26", 0, {"event": DRAFTTO(LEE, "l-2")}, "GUARD", ST("doc.ref", "l-2")),
 ("R7-MS25-letter-reference-reused-in-the-contact", R7_TWO_LETTERS, "MS25", 1, {"params": {"docRef": "l-1"}}, "GUARD", ST("doc.addressee", LEE)),
 ("R7-MS26-first-letters-signature-reused-for-the-second", R7_TWO_LETTERS, "MS26", 1,
  {"att": {"physician_signature": {"by": "p1", "bind": {"doc.ref": "l-1", "doc.addressee": SHAH}}}}, "ATTEST", ST("contact.lettersSent", ["l-1", "l-2"])),
 ("R7-MS26-same-letter-sent-twice", R7_TWO_LETTERS, "MS25", 1, {"event": SENDTO(SHAH)}, "PRE", ST("contact.lettersSent", ["l-1", "l-1"])),
 ("SON6-MS-26-letter-sent-naming-no-secure-channel", S3, "MS26", 0,
  {"event": E("MS26", {"signedBy": "p1"}, msg=(SHAH, "referral letter"), att=["physician_signature"], by="ms1")}, "PARAM", ST("doc.status", "SENT")),
 ("R7-MS01-letters-carried-in-from-an-earlier-contact", S3, "MS01", 0, {"init": {"contact.letters": ["l-1"]}}, "GUARD", NOOPEN),
])

R7_RPD = "R7-MR-release-declined-for-paperwork-remembered-apart-from-merits-declines"
R7_RLIFT = "R7-MR-paperwork-decline-lifted-by-approval-then-named-clinician-retrieves-and-release-sent"
R7_RCARE = "R7-MR-care-team-member-whose-paperwork-decline-was-lifted-earlier-retrieves"
R7_RREPD = "R7-MR-paperwork-decline-after-an-earlier-lift-clears-the-lift"
R7_REREVIEW = "R7-MR-document-captured-after-the-review-re-reviewed-then-coded"
R7_TRANS = "R7-MR-transcription-signed-by-the-dictating-practitioner-indexed-reviewed-coded"
R7_QOPEN = "R7-MR-document-captured-during-a-query-re-reviewed-addendum-then-coded"
R7_AMEND_REVIEW = "R7-MR-accepted-amendment-re-reviewed-then-coded"
R7_QADD = "R7-MR-document-captured-during-a-query-addendum-then-re-reviewed-then-coded"
MR["people"]["p9"] = ("physician", [])
MR["scenarios"] += [
 (R7_RPD, None, None, mri(), [RO("RELEASE"), RVER(), RREQ(0), RCONS(1), RPDECL(2), RCL()],
  [(4, {"record.paperworkDeclines": [RREC], "release.declineReason": "NO_VALID_AUTHORISATION"})], dict(RCLOSED, **{"release.status": "DECLINED"}), []),
 (R7_RLIFT, None, None, mri(record__paperworkDeclines=["c7"]),
  [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RAPP(2), RETR("c7", 3, "LABS"), RSEND(4, rec="c7", sc="LABS"), RCL()],
  [(4, {"record.paperworkLifts": ["c7"]}), (5, {"access.lastClinician": "c7"})], dict(RCLOSED, **{"release.status": "SENT"}), []),
 (R7_RCARE, None, None, mri(record__paperworkDeclines=["t1"], record__paperworkLifts=["t1"]),
  [RO("INTERNAL_ACCESS"), RETR("t1"), RCL()], [(1, {"access.lastClinician": "t1"})], RCLOSED, []),
 (R7_RREPD, None, None, mri(record__paperworkDeclines=["c7"], record__paperworkLifts=["c7"]),
  [RO("RELEASE"), RVER(), RREQ(0, rec="c7", sc="LABS"), RCONS(1, rec="c7", sc="LABS"), RPDECL(2), RCL()],
  [(4, {"record.paperworkLifts": []})], dict(RCLOSED, **{"release.status": "DECLINED"}), []),
 (R7_REREVIEW, None, None, mri(),
  [RO("DOCUMENTS"), RVER(), SCAN(), INDEX(), REVIEW(True), SCAN("d-2"), INDEX("d-2"), REVIEW(True), CODE(), RCL()],
  [(4, {"case.docSinceReview": False}), (5, {"case.docSinceReview": True, "case.unindexed": 1}), (7, {"case.docSinceReview": False, "case.unindexed": 0})],
  dict(RCLOSED, **{"coding.coder": "mr2", "record.indexed": ["d-1", "d-2"]}), []),
 (R7_TRANS, None, None, mri(),
  [RO("DOCUMENTS"), TRANS(), INDEX("d-2"), REVIEW(True), CODE(), RCL()],
  [(1, {"record.documents": ["d-0", "d-2"], "case.unindexed": 1})], dict(RCLOSED, **{"coding.drg": "DRG-683"}), []),
 (R7_QOPEN, None, None, mri(),
  [RO("DOCUMENTS"), SCAN(), INDEX(), REVIEW(False), QUERY, SCAN("d-2"), INDEX("d-2"), REVIEW(True), ADDEN, CODE(), RCL()],
  [(4, {"case.queryOpen": True}), (8, {"case.queryOpen": False, "case.reviewComplete": True})], dict(RCLOSED, **{"coding.coder": "mr2"}),
  [("p1", "documentation query")]),
 (R7_QADD, None, None, mri(),
  [RO("DOCUMENTS"), SCAN(), INDEX(), REVIEW(False), QUERY, SCAN("d-2"), INDEX("d-2"), ADDEN, REVIEW(True), CODE(), RCL()],
  [(7, {"case.reviewComplete": True, "case.docSinceReview": True})], dict(RCLOSED, **{"coding.coder": "mr2"}), [("p1", "documentation query")]),
 (R7_AMEND_REVIEW, None, None, mri(),
  [RO("AMENDMENT"), RVER(), SCAN(), INDEX(), REVIEW(True), AMREQ(0), ACC(1), REVIEW(True), CODE(), RCL()],
  [(6, {"case.docSinceReview": True})], dict(RCLOSED, **{"amend.status": "ACCEPTED", "coding.coder": "mr2"}), []),
]
MR["negatives"] += negs(MR, [
 # LC-D45a: the reviewer's findings, each named after its control
 ("SON6-MR-07-coding-after-a-document-captured-after-the-review", R7_REREVIEW, "MR11", 1, {"event": CODE()}, "GUARD", ST("coding.coder", "mr2")),
 ("SON6-MR-07b-coding-after-the-new-document-is-indexed-but-not-reviewed", R7_REREVIEW, "MR04", 1, {"event": CODE()}, "GUARD", ST("coding.coder", "mr2")),
 ("SON6-MR-08-review-of-record-with-new-document-never-indexed-seeded-index", R1, "MR11", 0, {"init": {"record.indexed": ["d-0"]}, "event": REVIEW(True)},
  "GUARD", ST("case.reviewComplete", True)),
 ("SON6-MR-09-transcribed-report-enters-record-without-practitioner-authentication", R1, "MR10", 0, {"params": {"docType": "TRANSCRIPTION"}}, "PARAM",
  ST("record.documents", ["d-0", "d-1"])),
 # R7 sweep: review, index and coding order
 ("R7-MR11-earlier-document-indexed-to-cover-a-new-capture", R1, "MR11", 0, {"params": {"docRef": "d-0"}}, "GUARD", ST("record.indexed", ["d-0"])),
 ("R7-MR04-review-with-the-only-capture-unindexed-and-old-index-seeded", R1, "MR11", 0, {"init": {"record.indexed": ["d-0", "d-9"]}, "event": REVIEW(True)},
  "GUARD", ST("case.reviewComplete", True)),
 ("R7-MR04-second-review-with-no-new-document", R7_REREVIEW, "MR10", 1, {"event": REVIEW(True)}, "GUARD", ST("coding.coder", "mr2")),
 ("R7-MR01-review-carried-in-from-an-earlier-case", R1, "MR01", 0, {"init": {"case.reviewedBy": "mr1", "case.docSinceReview": False}}, "GUARD", RNO),
 ("R7-MR07-document-captured-during-query-coded-after-addendum-without-review", R7_QADD, "MR04", 1, {"event": CODE()}, "GUARD", ST("coding.coder", "mr2")),
 ("R7-MR07-coding-while-the-query-is-open-after-a-re-review", R7_QOPEN, "MR06", 0, {"event": CODE()}, "GUARD", ST("coding.coder", "mr2")),
 ("R7-MR07-coding-after-an-accepted-amendment-without-review", R7_AMEND_REVIEW, "MR04", 1, {"event": CODE()}, "GUARD", ST("coding.coder", "mr2")),
 ("R7-MR33-transcription-unsigned", R7_TRANS, "MR33", 0, {"att": {"practitioner_signature": None}}, "ATTEST", ST("record.documents", ["d-0", "d-2"])),
 ("R7-MR33-transcription-signed-by-another-than-the-named-practitioner", R7_TRANS, "MR33", 0, {"att": {"practitioner_signature": {"by": "p9"}}}, "ATTEST",
  ST("record.documents", ["d-0", "d-2"])),
 ("R7-MR33-transcription-signer-not-on-the-care-team", R7_TRANS, "MR33", 0, {"params": {"signedBy": "p9"}, "att": {"practitioner_signature": {"by": "p9"}}}, "GUARD",
  ST("record.documents", ["d-0", "d-2"])),
 ("R7-MR33-transcription-reuses-a-document-reference", R7_TRANS, "MR33", 0, {"params": {"docRef": "d-0"}}, "GUARD", ST("record.revision", 1)),
 ("R7-MR33-transcription-by-a-conflicted-specialist", R7_TRANS, "MR33", 0, {"by": "mr9"}, "GUARD", ST("record.documents", ["d-0", "d-2"])),
 # LC-D45b
 ("R7-MR12-care-team-clinician-declined-for-paperwork-not-lifted", R9, "MR12", 0, {"init": {"record.paperworkDeclines": ["p1"]}}, "GUARD", ST("access.lastClinician", "p1")),
 ("R7-MR12-merits-decline-not-lifted-by-a-lift-entry", R9, "MR12", 0, {"init": {"record.declinedRecipients": ["p1"], "record.paperworkLifts": ["p1"]}}, "GUARD",
  ST("access.lastClinician", "p1")),
 ("R7-MR12-paperwork-decline-not-lifted-by-signing-alone", R7_RLIFT, "MR17", 0, {"event": RETR("c7", 2, "LABS")}, "GUARD", ST("access.lastClinician", "c7")),
 ("R7-MR-paperwork-decline-not-lifted-by-expired-authorisation", R7_RLIFT, "MR17", 0, {"event": RAPP(11), "before": {3: {"params": {"expiresAt": 10}}}}, "GUARD",
  ST("record.paperworkLifts", ["c7"])),
 ("R7-MR-paperwork-decline-after-a-lift-blocks-the-clinician-again", R7_RREPD, "MR30", 0, {"event": RETR("c7", 3, "LABS")}, "GUARD", ST("access.lastClinician", "c7")),
 ("R7-MR14-merits-declined-recipient-not-asked-again", R7_RLIFT, "MR14", 0, {"init": {"record.declinedRecipients": ["c7"]}}, "GUARD", ST("release.status", "REQUESTED")),
 ("R7-MR18-paperwork-reason-on-the-merits-decline", R5, "MR18", 0, {"params": {"reason": "NO_VALID_AUTHORISATION"}}, "PARAM", ST("release.status", "DECLINED")),
 ("R7-MR32-merits-reason-on-the-paperwork-decline", R7_RPD, "MR32", 0, {"params": {"reason": "NOT_MINIMUM_NECESSARY"}}, "PARAM", ST("release.status", "DECLINED")),
 ("R7-MR32-paperwork-decline-by-a-specialist", R7_RPD, "MR32", 0, {"by": "mr1"}, "ACTOR", ST("release.status", "DECLINED")),
 ("R7-MR32-paperwork-decline-by-deputy-inside-the-window", R7_RPD, "MR32", 0, {"by": "po2"}, "GUARD", ST("release.status", "DECLINED")),
 ("R7-MR01-paperwork-lifts-as-text", R3, "MR01", 0, {"init": {"record.paperworkLifts": "c7"}}, "GUARD", RNO),
])

# =====================================================================================================================
# r8: LC-D36 round 4 (REVIEW-D115-r7-reviewer-opus: HOLD; owner LC-D48, CL-OWNER-DECISION-20261211-D48-r1). A negative per
# finding named after its control id (OPUS7-), R8- class-sweep negatives over every signature, set-up, money and close op of both
# records, and liveness positives (R8-).
# =====================================================================================================================
R8_TWO_PROVIDERS = "R8-MS-two-letters-to-a-provider-and-the-insurer-each-with-its-own-bound-signature"
R8_LATER_LETTER = "R8-MS-later-contact-of-the-patient-sends-letter-l-1-again-with-a-fresh-signature"
R8_ENTRY_LETTER = "R8-MS-chart-entry-filed-between-draft-and-send-letter-signed-for-the-new-revision"
R8_PD_NONE = "R8-MS-paperwork-decline-no-authorisation-when-none-was-signed"
R8_LATE_PAID = "R8-MS-insurer-paid-nothing-on-a-paid-claim-patient-billed-the-full-fee"
MS["scenarios"] += [
 (R8_TWO_PROVIDERS, None, None, msi(),
  [O("OFFICE"), VER(), DRAFTTO(SHAH, "l-1"), SENDTO(SHAH), DRAFTTO("Payer-A", "l-2"), SENDTO("Payer-A"), CL()],
  [(3, {"contact.lettersSent": ["l-1"]}), (5, {"contact.lettersSent": ["l-1", "l-2"], "doc.addressee": "Payer-A"})], CLOSED,
  [(SHAH, "patient report"), ("Payer-A", "patient report")]),
 (R8_LATER_LETTER, None, None, msi(record__contactRefs=["ct-0"], record__revision=3),
  [O("OFFICE"), VER(), DRAFT, SENDDOC, CL()], [(0, {"record.contactRefs": ["ct-0", "ct-1"]}), (3, {"doc.status": "SENT"})],
  dict(CLOSED, **{"contact.lettersSent": ["l-1"]}), [(SHAH, "referral letter")]),
 (R8_ENTRY_LETTER, None, None, msi(),
  [O("OFFICE"), VER(), DRAFT, ENTRY(), SENDDOC, CL()], [(3, {"record.revision": 1}), (4, {"doc.status": "SENT"})], CLOSED,
  [(SHAH, "referral letter")]),
 (R8_PD_NONE, None, None, msi(),
  [O("RECORDS"), VER(), REQ(0), PDECL(2, reason="NO_AUTHORISATION"), CL()],
  [(3, {"record.paperworkDeclines": [REC_], "release.declineReason": "NO_AUTHORISATION"})], dict(CLOSED, **{"release.status": "DECLINED"}), []),
 (R8_LATE_PAID, None, None, msi(visit=dict(copy.deepcopy(MS_VISIT), claimStatus="PAID", insurerPaid=0), record__claimedVisits=["v-1"]),
  [O("BILLING"), VER(), BILLV(due=80), PAY(80, "r-1"), CL()], [(2, {"bill.due": 80})], dict(CLOSED, **{"bill.paid": 80}), []),
]
SIGB = lambda **kw: {"att": {"physician_signature": {"bind": dict({"contact.patientId": "P-100", "contact.ref": "ct-1", "record.revision": 0,
                                                                   "doc.ref": "l-1", "doc.addressee": SHAH}, **{k.replace("__", "."): v for k, v in kw.items()})}}}
PSIG = lambda key="practitioner_signature", **kw: {"att": {key: {"bind": dict({"record.patientId": "P-100", "contact.ref": "ct-1", "record.revision": 0},
                                                                              **{k.replace("__", "."): v for k, v in kw.items()})}}}
MS["negatives"] += negs(MS, [
 # H1 (AC08): the reviewer's findings, each named after its control
 ("OPUS7-MS-LET-01-physician-signature-from-another-patients-letter-sends-this-patients-letter", S3, "MS26", 0, SIGB(contact__patientId="P-200"), "ATTEST",
  ST("doc.status", "SENT")),
 ("OPUS7-MS-LET-02-same-patient-later-contact-signature-replayed-for-a-new-letter", R8_LATER_LETTER, "MS26", 0, SIGB(contact__ref="ct-0", record__revision=3),
  "ATTEST", ST("doc.status", "SENT")),
 # R8 sweep: every signature of the record bound to the patient, this contact and the record's revision
 ("R8-MS26-signature-naming-only-the-letter-reference-and-addressee", S3, "MS26", 0,
  {"att": {"physician_signature": {"bind": {"doc.ref": "l-1", "doc.addressee": SHAH}}}}, "ATTEST", ST("doc.status", "SENT")),
 ("R8-MS26-signature-given-before-a-chart-entry-sends-the-letter-after-it", R8_ENTRY_LETTER, "MS26", 0, SIGB(record__revision=0), "ATTEST", ST("doc.status", "SENT")),
 ("R8-MS26-signature-for-another-addressee", R8_TWO_PROVIDERS, "MS26", 1, SIGB(doc__ref="l-2", doc__addressee=SHAH), "ATTEST",
  ST("contact.lettersSent", ["l-1", "l-2"])),
 ("R8-MS12-entry-signature-from-another-contact-at-the-same-revision", S1, "MS12", 0, PSIG(contact__ref="ct-0"), "ATTEST", ST("record.revision", 1)),
 ("R8-MS12-entry-signature-from-another-patient", S1, "MS12", 0, PSIG(record__patientId="P-200"), "ATTEST", ST("record.revision", 1)),
 ("R8-MS13-amendment-signature-from-another-contact", S1, "MS13", 0, PSIG(contact__ref="ct-0", record__revision=1), "ATTEST", ST("record.revision", 2)),
 ("R8-MS10-intake-signature-from-an-earlier-contact", S1, "MS10", 0,
  {"att": {"signed_intake_form": {"bind": {"contact.patientId": "P-100", "contact.ref": "ct-0", "record.revision": 0}}}}, "ATTEST", ST("appt.status", "ARRIVED")),
 ("R8-MS10-intake-signature-bound-only-to-the-patient", S1, "MS10", 0, {"att": {"signed_intake_form": {"bind": {"contact.patientId": "P-100"}}}}, "ATTEST",
  ST("appt.status", "ARRIVED")),
 # R8 set-up: revision and contact reference required, the reference new to the record
 ("R8-MS01-record-revision-absent-at-set-up", S3, "MS01", 0, {"init": {"record.revision": DROP}}, "GUARD", NOOPEN),
 ("R8-MS01-record-revision-negative", S3, "MS01", 0, {"init": {"record.revision": -1}}, "GUARD", NOOPEN),
 ("R8-MS01-contact-reference-absent", S3, "MS01", 0, {"init": {"contact.ref": DROP}}, "GUARD", NOOPEN),
 ("R8-MS01-contact-reference-blank", S3, "MS01", 0, {"init": {"contact.ref": " "}}, "GUARD", NOOPEN),
 ("R8-MS01-contact-reference-of-an-earlier-contact", S3, "MS01", 0, {"init": {"record.contactRefs": ["ct-0", "ct-1"]}}, "GUARD", NOOPEN),
 ("R8-MS01-contact-references-as-text", S3, "MS01", 0, {"init": {"record.contactRefs": "ct-0"}}, "GUARD", NOOPEN),
 # H2 (AC04): money never below 0, the patient's bill never above the fee
 ("OPUS7-MS-BILL-01-negative-insurer-payment-bills-more-than-the-fee", R6_BILL_AFTER_CLAIM, "MS22", 0,
  {"init": {"visit.claimStatus": "PAID", "visit.insurerPaid": -40}, "params": {"due": 120}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R8-MS22-recoupment-posted-negative-bill-at-the-fee", R6_BILL_AFTER_CLAIM, "MS22", 0,
  {"init": {"visit.insurerPaid": -10}, "params": {"due": 80}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R8-MS22-self-pay-bill-above-the-fee", R7_SELFPAY, "MS22", 0, {"params": {"due": 100}}, "GUARD", ST("bill.status", "ISSUED")),
 ("R8-MS22-claimed-in-this-contact-bill-above-the-fee", S2, "MS22", 0, {"params": {"due": 81}}, "GUARD", ST("bill.status", "ISSUED")),
 # non-blocking (OPUS7-MS-PW-01): NO_AUTHORISATION while an authorisation in force for this recipient and scope is on file
 ("OPUS7-MS-PW-01-paperwork-reason-no-authorisation-while-a-valid-one-is-on-file", R7_PD, "MS33", 0, {"params": {"reason": "NO_AUTHORISATION"}}, "GUARD",
  ST("release.status", "DECLINED")),
])

R8_RECODE = "R8-MR-document-captured-after-coding-indexed-re-reviewed-and-recoded-then-closed"
R8_RECODE_AMEND = "R8-MR-amendment-accepted-after-coding-re-reviewed-and-recoded-then-closed"
R8_RECODE_QUERY = "R8-MR-document-after-coding-queried-addendum-then-recoded-and-closed"
R8_LIVE = "R8-MR-scan-and-transcription-on-a-record-at-revision-3-indexed-reviewed-coded-closed"
R8_LATER_CASE = "R8-MR-later-case-of-the-patient-amendment-agreed-in-this-case"
R8_RPD_NONE = "R8-MR-paperwork-decline-no-authorisation-when-none-was-signed"
MR["scenarios"] += [
 (R8_RECODE, None, None, mri(),
  [RO("DOCUMENTS"), RVER(), SCAN(), INDEX(), REVIEW(True), CODE(), SCAN("d-9"), INDEX("d-9"), REVIEW(True), CODE(), RCL()],
  [(5, {"coding.revision": 1}), (6, {"record.revision": 2}), (9, {"coding.revision": 2, "coding.log": ["I10;E11.9", "I10;E11.9"]})],
  dict(RCLOSED, **{"case.outcome": "COMPLETED"}), []),
 (R8_RECODE_AMEND, None, None, mri(),
  [RO("AMENDMENT"), RVER(), SCAN(), INDEX(), REVIEW(True), CODE(), AMREQ(0), ACC(1), REVIEW(True), CODE(), RCL()],
  [(5, {"coding.revision": 1}), (7, {"record.revision": 2}), (9, {"coding.revision": 2})], dict(RCLOSED, **{"amend.status": "ACCEPTED"}), []),
 (R8_RECODE_QUERY, None, None, mri(),
  [RO("DOCUMENTS"), RVER(), SCAN(), INDEX(), REVIEW(True), CODE(), SCAN("d-9"), INDEX("d-9"), REVIEW(False), QUERY, ADDEN, CODE(), RCL()],
  [(10, {"record.revision": 3, "case.reviewComplete": True}), (11, {"coding.revision": 3})], RCLOSED, [("p1", "documentation query")]),
 (R8_LIVE, None, None, mri(record__revision=3),
  [RO("DOCUMENTS"), RVER(), SCAN(), TRANS(), INDEX("d-2"), INDEX(), REVIEW(True), CODE(), RCL()],
  [(3, {"record.revision": 5}), (7, {"coding.revision": 5})], dict(RCLOSED, **{"coding.coder": "mr2"}), []),
 (R8_LATER_CASE, None, None, mri(record__caseRefs=["cs-0"], record__revision=4),
  [RO("AMENDMENT"), RVER(), AMREQ(0), ACC(1), RCL()], [(0, {"record.caseRefs": ["cs-0", "cs-1"]}), (3, {"record.revision": 5})],
  dict(RCLOSED, **{"amend.status": "ACCEPTED"}), []),
 (R8_RPD_NONE, None, None, mri(),
  [RO("RELEASE"), RVER(), RREQ(0), RPDECL(2, reason="NO_AUTHORISATION"), RCL()],
  [(3, {"record.paperworkDeclines": [RREC], "release.declineReason": "NO_AUTHORISATION"})], dict(RCLOSED, **{"release.status": "DECLINED"}), []),
]
RSIG = lambda key, **kw: {"att": {key: {"bind": dict({"record.patientId": "P-300", "case.ref": "cs-1", "record.revision": 0},
                                                      **{k.replace("__", "."): v for k, v in kw.items()})}}}
AGREE = lambda **kw: RSIG("author_agreement", **dict({"amend__ref": "am-1", "amend__entry": "d-0"}, **kw))
MR["negatives"] += negs(MR, [
 # H1 (AC08): the reviewer's findings, each named after its control
 ("OPUS7-MR-SIG-02-author-agreement-from-another-patients-amendment", R11, "MR22", 0, AGREE(record__patientId="P-400"), "ATTEST", ST("amend.status", "ACCEPTED")),
 ("OPUS7-MR-SIG-03-addendum-signature-bound-only-to-the-patient", R2, "MR06", 0, {"att": {"clinician_signature": {"bind": {"record.patientId": "P-300"}}}},
  "ATTEST", ST("record.amendments", ["ad-1"])),
 # R8 sweep
 ("R8-MR22-author-agreement-from-an-earlier-case", R8_LATER_CASE, "MR22", 0, AGREE(case__ref="cs-0", record__revision=4), "ATTEST", ST("amend.status", "ACCEPTED")),
 ("R8-MR22-author-agreement-naming-only-the-amendment", R11, "MR22", 0, {"att": {"author_agreement": {"bind": {"amend.ref": "am-1", "amend.entry": "d-0"}}}},
  "ATTEST", ST("amend.status", "ACCEPTED")),
 ("R8-MR22-author-agreement-given-before-a-later-document", R8_RECODE_AMEND, "MR22", 0, AGREE(record__revision=0), "ATTEST", ST("amend.status", "ACCEPTED")),
 ("R8-MR06-addendum-signature-from-another-case-at-the-same-revision", R2, "MR06", 0, RSIG("clinician_signature", case__ref="cs-0", record__revision=1),
  "ATTEST", ST("record.amendments", ["ad-1"])),
 ("R8-MR06-addendum-signature-from-an-earlier-revision", R8_RECODE_QUERY, "MR06", 0, RSIG("clinician_signature", record__revision=1), "ATTEST",
  ST("case.queryOpen", False)),
 ("R8-MR33-transcription-signature-from-another-case", R7_TRANS, "MR33", 0, RSIG("practitioner_signature", case__ref="cs-0"), "ATTEST",
  ST("record.documents", ["d-0", "d-2"])),
 ("R8-MR33-transcription-signature-from-another-patient", R7_TRANS, "MR33", 0, RSIG("practitioner_signature", record__patientId="P-400"), "ATTEST",
  ST("record.documents", ["d-0", "d-2"])),
 ("R8-MR01-record-revision-absent-at-set-up", R1, "MR01", 0, {"init": {"record.revision": DROP}}, "GUARD", RNO),
 ("R8-MR01-record-revision-negative", R1, "MR01", 0, {"init": {"record.revision": -2}}, "GUARD", RNO),
 ("R8-MR01-case-reference-absent", R1, "MR01", 0, {"init": {"case.ref": DROP}}, "GUARD", RNO),
 ("R8-MR01-case-reference-of-an-earlier-case", R1, "MR01", 0, {"init": {"record.caseRefs": ["cs-1"]}}, "GUARD", RNO),
 ("R8-MR01-case-references-first-entry-blank", R1, "MR01", 0, {"init": {"record.caseRefs": [" ", "cs-0"]}}, "GUARD", RNO),
 # H3 (OPUS7-MR-REV-02): coding stale after a later document, amendment or addendum; recoded before close
 ("OPUS7-MR-REV-02-document-captured-after-coding-case-closes-with-stale-codes", R8_RECODE, "MR04", 1, {"event": RCL()}, "GUARD", ST("case.status", "CLOSED")),
 ("R8-MR30-close-after-a-transcription-filed-after-coding", R7_TRANS, "MR30", 0, {"insert": TRANS("d-5")}, "GUARD", ST("case.status", "CLOSED")),
 ("R8-MR30-close-after-an-amendment-accepted-after-coding", R8_RECODE_AMEND, "MR04", 1, {"event": RCL()}, "GUARD", ST("case.status", "CLOSED")),
 ("R8-MR30-close-after-an-addendum-after-coding", R8_RECODE_QUERY, "MR07", 1, {"event": RCL()}, "GUARD", ST("case.status", "CLOSED")),
 ("R8-MR07-recoding-when-the-coding-is-current", R1, "MR08", 0, {"event": CODE()}, "GUARD", ST("coding.log", ["I10;E11.9", "I10;E11.9"])),
 ("R8-MR07-recoding-after-capture-before-index-and-review", R8_RECODE, "MR11", 1, {"event": CODE()}, "GUARD", ST("coding.revision", 2)),
 ("R8-MR01-coding-carried-in-from-an-earlier-case", R1, "MR01", 0, {"init": {"coding": {"codes": "I10", "revision": 0}}}, "GUARD", RNO),
 # non-blocking (OPUS7-MR-PW-01)
 ("OPUS7-MR-PW-01-paperwork-reason-no-authorisation-while-a-valid-one-is-on-file", R7_RPD, "MR32", 0, {"params": {"reason": "NO_AUTHORISATION"}}, "GUARD",
  ST("release.status", "DECLINED")),
])

# =====================================================================================================================
# r9: REVIEW-D115-r8-reviewer-opus-delta [REGRESSION]: record.revision bounded at set-up; one negative per control id.
# =====================================================================================================================
BIGREV = 1.152921504606847e+18
MS["negatives"] += negs(MS, [
 ("OPUS8-MS-SIG-01-revision-at-2e60-one-chart-signature-files-two-entries", S1, "MS01", 0, {"init": {"record.revision": BIGREV}}, "GUARD", NOOPEN),
])
MR["negatives"] += negs(MR, [
 ("OPUS8-MR-REV-02-revision-at-2e60-later-scan-does-not-stale-the-coding-case-closes", R8_RECODE, "MR01", 0, {"init": {"record.revision": BIGREV}}, "GUARD", RNO),
 ("OPUS8-MR-SIG-02-revision-at-2e60-one-transcription-signature-files-two-documents", R7_TRANS, "MR01", 0, {"init": {"record.revision": BIGREV}}, "GUARD", RNO),
])

# =====================================================================================================================
# Build: postCloseDuty on the revocation ops (rule 5), then write payload and SRCX.
# =====================================================================================================================
POST_CLOSE = {"MS16": "A revocation of a release authorisation must be recorded whenever the patient makes it, also after the contact closed, so no later contact or retrieval relies on it.",
              "MR16": "A revocation of a release authorisation must be recorded whenever the patient makes it, also after the case closed, so no later case or retrieval relies on it.",
              "MS11": "A laboratory result for the patient must reach its ordering clinician whatever happened to the contact: routing is also needed after the contact closed or was withdrawn.",
              "MS31": "A laboratory result that MS11 cannot route to its ordering clinician must still reach a clinician (the clinician on duty), also after the contact closed or was withdrawn."}
_build = kwm_build.build_record


def build_record(D, spec):
    rec, f = _build(D, spec)
    for o in rec["depth"]["operations"]:
        if o["id"] in POST_CLOSE:
            o["postCloseDuty"] = {"reason": POST_CLOSE[o["id"]]}
    px, kl = ("MS", "KL-MS-7") if spec is MS else ("MR", "KL-MR-6")
    rec["depth"]["lintWaivers"] = [{"rule": "D11_SELF_DEALING", "op": f"{px}{n}", "kl": kl, "reason": (
        "the patient's (or verified proxy's) own act on the patient's own record: the actor must be the subject; the signing op's "
        "conflict check is under an OR (absent list = empty) and the revocation carries none, so that no conflict list can refuse it")} for n in ("15", "16")]
    rec["depth"]["reviewLintAccepted"] = ({
        "RL1_CARRIED_IN:consent.status": "KL-MS-5: an authorisation is carried into a contact only as REVOKED (MS01 guard), which only blocks a release",
        "RL1_CARRIED_IN:result.routed": "KL-MS-5: result.routed is the result feed's mark, set before or after the contact; MS31 still routes any unrouted result in every status"}
        if spec is MS else {
        "RL1_CARRIED_IN:consent.status": "KL-MR-4: an authorisation is carried into a case only as REVOKED (MR01 guard), which only blocks a release or access",
        "RL1_CARRIED_IN:record.indexed": "KL-MR-5 (r7): MR04/MR07 rest on case.unindexed written by MR10/MR33/MR11 of this case; record.indexed is the earlier cases' index, and a seeded entry only blocks indexing"})
    rec["depth"]["corpusWaivers"] = [{"class": "absent-actor", "op": f"{px}{'04' if spec is MS else '13'}", "kl": "KL-MS-6" if spec is MS else "KL-MR-5",
                                      "reason": "a must-go-through report (symptoms to the clinician / privacy incident) is never refused because the reporter is recorded absent"}]
    if spec is MR:
        rec["depth"]["corpusWaivers"] += [{"class": "consent-withdrawal", "op": "MR12", "kl": "KL-MR-2", "reason": (
            "care-team access for the patient's own treatment does not rest on the release authorisation; a revoked authorisation still "
            "blocks MR12 access for any clinician who is not on the care team")},
                                     {"class": "consent-withdrawal", "op": "MR32", "kl": "KL-MR-3", "reason": (
            "r8: a paperwork decline after the patient revoked the authorisation is the protective outcome (it only blocks the release); "
            "MR32 now reads the authorisation only to refuse NO_AUTHORISATION while one in force for this recipient and scope is on file")}]
    return rec, f


def write(D, out, ts):
    recs, facts = [], []
    for s in (MS, MR):
        r, f = build_record(D, s)
        recs.append(r); facts.append(f)
    payload = {"schema": "peopleworks.atlas.dossier-batch.v2-depth", "batchId": BATCH, "workerName": "Claude", "timestampUtc": ts,
               "stage": "DEPTH_DRAFT_PENDING_INDEPENDENT_DEPTH_REVIEW",
               "authority": "LC-D14, LC-D15, LC-D16; LC-D26 split of retired CL-ONET-20261209-D101-r7; LC-D31c core first version; pilot scope CL-PILOT-DEPTH-PRIORITY-20261208-r1",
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
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(write(sys.argv[1], sys.argv[2], ts), ts)
