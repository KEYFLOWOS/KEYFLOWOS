"""CL-ONET-20261224-D311-r4 (r1 notes, then the r2, r3 and r4 blocks at the end). r1: CL-ONET-20261224-D311-r1: 43-3071.00 Tellers (Finance sector) and 11-3013.01 Security Managers (Security sector). LC-D69e depth
batch D311 (decisions/CL-OWNER-DECISION-20261223-D69-r1.json; scope scope/CL-DEPTH-REOPEN-D69-r1.json, batch D311: top-reach codes, no
pilot), LC-D36 two-key all-Claude program. 43-3071.00 is NOT_ADMITTED with breadthAdmit true in the scope file, so its record carries
depth.breadthAdmission (LC-D69f, reversedIn null: never admitted, never reversed; brief step 4b read under the LC-D69 override);
11-3013.01 is BASELINE (no breadth entry). LC-D31c core first version: at most 40 operations per record (TL 34, SC 40), every O*NET 31.0
task covered. Engine kwm-engine-v2.18 (tools/scenario_run.py, unchanged). Every op carries its computational mechanism (LC-D53c /
EG-008, MECH:M01..M12; every human-attested, physical or judgement act is M12; no op is M11, so nothing is put to a language model).
Author session session_live/author-D311r1 (batch lock token 1 and both DEPTH-CLAIMS entries already held on the branch). Task ids,
ratings, DWAs, skills, knowledge and software come from the kit (tools/onet_facts.py on the pinned O*NET 31.0 archive, sha256
5503...87cd); every task of both codes has IM and FT rows.

What changed from the last revision and why (finding -> fix)
 Neither code has an earlier depth payload or authoring file (no lastDepthBatch; no authoring/batch_*.py names either code; both have
 only lean dossiers), so there is no hold, audit or reversal to answer: both records are written new on the house patterns of
 batch_d310r6.py (helpers, the safety Core, extra_emergency, down_rule and the r6 escalation window verbatim), with the lessons of
 D307-D310 built in from r1 rather than waiting for the same findings:
 - Emergency: every role whose people can be present calls emergency services through its own ungated op (TL: teller, head teller,
   branch manager and one branch-visitor role for customers, couriers, contractors and anyone else in the branch; SC: security manager,
   site director, security officer and one site-visitor role); each is open in every status but CLOSED (also before the open), with no
   roster, attestation, approval, qualification or timer, and repeated calls are never refused. An open emergency stops every routine
   step - cash, payments, transfers, counter service, inspections, drills - and every close, until a signed all-clear bound to the call
   count by the duty clearer's role, or by the fallback role only when the duty clearer is not free or 15 minutes after the latest
   call (r6 window of batch_d310r6.py). An urgent request for police attendance is the emergency call itself (emergency services =
   police, fire, ambulance); the security manager's law-enforcement coordination (SC12) is non-urgent liaison and is never needed to
   call for help.
 - Signatures, co-signatures and approvals need an active, present, unsuspended, unconflicted, rostered person who is not the actor:
   every dual-control count (opening issue, vault audit, shipment, transfer, special deposit, end-of-shift balance) names its head
   teller (headId) who signs personally; head-teller and branch-manager approvals run through APPROVE_THEN_EXECUTE with the same checks;
   director decisions on 11-3013.01 are by a rostered, present, unsuspended, unconflicted director who did not author the item.
 - No deadlock when the only qualified person is absent: a mandatory named duty clearer at set-up (duty.clearer) with the fallback
   role and the escalation window; scalar membership checks only (never list equality); hand-over only to a rostered, present,
   unsuspended, unconflicted person of the owner role.
 - Set-up refuses pre-set workflow state (Core.workflow_absent) and type-checks every list, limit, fee and rate it reads.
 - Returns and declines are tied to the document, not the approver: a returned policy, plan or budget goes back to the returning
   director for the rest of the period (returner kept on approval); decided references are canonical ids, so a case or spacing variant
   cannot be re-drafted, and a decided reference is never decided again.
 - Timestamps where windows matter: every step the engine does not stamp itself carries its time (clock.at); checks carry their issue
   time and stale or post-dated checks are refused on the guard; late fees follow the due time; re-entry of repeatable reviews, feeds
   and counts is guarded by time or by a key used once.
 - Money in integer cents with running balances: the drawer and the vault are running totals moved only by signed counts and
   dual-controlled transfers; payouts never exceed the drawer, the account's available balance less what the shift already debited,
   or the teller limit unless a head teller approved that exact amount for that account (TL26); deposits never push the drawer over
   its limit; every transaction key, check number, official check number, bond, order and letter reference is used once.
 - Self-dealing and retaliation: a teller never serves themself, a relative or a blocked person, never transacts on an account they or
   a relative hold; a manager never investigates, or keeps evidence about, a breach in which they are the subject; no written
   warning or dismissal review against an officer who called emergency services or reported a workplace concern in the period.
 - Negatives reject on the guard, not on PARAM, wherever the attack is a value the guard must refuse.
Self-checks of r1 (step 2 of the brief): depth_check DEPTH_OK, review_lint REVIEW_LINT_CLEAN, pre_attack PRE_ATTACK_OK; rebuilt twice,
identical bytes apart from timestampUtc. Known gaps are declared in knownLimitations (KL-TL-*, KL-SC-*).
usage (r1): python3 -I authoring/batch_d311r1.py $ONET <any output path ending in -r1.json>

r2 (CL-ONET-20261224-D311-r2) - author repair after attack round 1, AUDIT-A1-D311-r1.json (AUDIT_NOT_FIT: 5 major, 6 moderate, no
critical; the SC12 D11_SUBJECT_UNBOUND waiver under KL-SC-BREACH was judged ACCEPTED and is kept). Author session
session_live/author-D311r2 (never attacks, reviews or records D311). Whole-file revision of r1; the BRIEF lessons of D307-D310 are kept
unchanged. Every fix is a class swept across both records (LC-D50); every A1 control that was an unsafe accept replays as a same-named
N-R2-A1-* negative that rejects on the guard (or on the attestation for a missing or forged signature), every liveness control as an
accepting R2-A1-* scenario; the swept class negatives are N-R2-*. Ops: 43-3071.00 35 (TL40 added), 11-3013.01 40 (unchanged count).
What changed in r2 and why (A1 finding -> fix)
 A1-TL-AC04-fx-local-amount-unbound major (14,990.00 paid out for 0.01 of foreign currency) -> TL15 binds local = foreign x posted rate
    in the guard. The engine only adds, so the product is long multiplication: the foreign amount's decimal digit parts fd0..fd6 each
    read their product fp_i from the rate sheet's table of multiples fx.bt / fx.st (rate x 1..9 x 10^0..6, in local cents x 10^6), which
    TL01 verifies entry by entry against the posted rate by additions only; the local amount's digit parts ld0..ld7 with lm_j = ld_j x
    10^6 (literal constants) must satisfy localMicros <= rawMicros + 500000 < localMicros + 1000000: rounding rule declared, half a cent
    rounded up (KL-TL-FX; at most 99,999.99 foreign and 999,999.99 local per exchange, rates at most 100). N-R2-A1-TL-AC04-fx-*,
    N-R2-TL-TL01-setup-fx-*.
 A1-TL-AC04-bond-check-to-third-party-payee major (settlement check made out to the teller, any amount up to the bond limit) -> TL12
    has a payee id (payeeId): a bond settlement only against the bond's own register record (TL11 kind BOND: holder = registered owner,
    available = redemption value) for exactly that value, owner = purchaser = payee; swept: a cashier's check or money order is never
    payable to the teller, the approving head teller or a relative of staff; services (TL19) and large-payout approvals (TL26) only on
    current or savings records. N-R2-A1-TL-AC04-bond-*, N-R2-TL-TL12-*, N-R2-TL-TL19/TL26-*-bond-record.
 A1-TL-AC07-account-debit-without-customer-authority major (cashier's check drawn on the account with no holder signature) -> TL12
    needs the purchaser's own signature (customer_signature, signer = customerId, bound to the case and the instrument count) for every
    instrument; swept: TL10's signature is also bound to the transaction count. N-R2-A1-TL-AC07-*, N-R2-TL-TL10-signature-*.
 A1-TL-AC06-unpayable-check-blocks-drawer-balance / -blocks-withdrawals major (an accepted check nobody can pay blocks withdrawals,
    balancing and CLOSED for the shift) -> new TL40 (owner, no emergency, only the waiting check by its number) releases it unpaid to the
    presenter; it moves no money. R2-A1-TL-AC06-unpayable-on-us-check-released-*; N-R2-TL-TL40-*.
 A1-TL-AC06-rejected-check-cannot-be-reexamined moderate -> TL08 keeps check.final instead of refusing every examined number: a check
    rejected for a curable defect (not endorsed, payee not identified) or released (TL40) may be examined again; any other rejection and
    every deposited or cashed check (TL09/TL10 usedNo) is final, each list value tied to the outcome. R2-A1-TL-AC06-unendorsed-*;
    N-R2-TL-TL08/TL09/TL10-*.
 A1-TL-AC03-discrepancy-letter-to-unrelated-holder moderate -> TL22 writes about a discrepancy only for an account on disc.accounts,
    which only TL18 (account problem) and TL14 (special-deposit count difference) fill, tied to the outcome (discAcct); the teller's own
    opening, vault, journal or drawer differences never reach a customer. N-R2-A1-TL-AC03-*, N-R2-TL-TL14/TL18/TL22-*.
 A1-SC-AC02-subject-owner-writes-own-breach-report / -subject-handed-the-case-closes-it major -> SC08 keeps every named subject
    (breach.subjects); a subject is barred for the period from every owner act (resolution, report, crime report, close, all owner ops),
    from investigation and evidence (conflict check), and SC36 never hands the case to a subject; when the owner is named the director
    reassigns to a manager who is not a subject. R2-A1-SC-AC02-owner-named-suspect-*; N-R2-A1-SC-AC02-*, N-R2-SC-SC08/SC10/SC12-*.
 A1-SC-AC04-no-revised-budget-after-approval moderate (KL-SC-FINANCE promised a revision) -> SC28 also revises an approved budget (a
    different amount, never below what was bought); SC29 puts exactly the approved amount in force (budget.approvedCents) and a return
    leaves the earlier amount in force, so purchases (SC30) and the spend review (SC31) read the amount in force, also while a revision
    waits. R2-A1-SC-AC04-*; N-R2-SC-SC28/SC29/SC30/SC31-*.
 A1-SC-AC05-plan-approved-after-event moderate -> SC27 approves only while now < the event time; afterwards a plan can only be
    returned. N-R2-A1-SC-AC05-*.
 A1-SC-AC08-gate-officers-count-for-event moderate -> SC17 posts EVENT / EXECUTIVE_PROTECTION officers only to the plan waiting for the
    director (eventRef), counted in plan.posted / plan.ep (reset by SC26); standing posts never count, an officer never holds a standing
    and an event post together; SC27 reads plan.posted and plan.ep. N-R2-A1-SC-AC08-*, N-R2-SC-SC17-*.
 A1-SC-AC06-crime-report-after-containment moderate -> SC12 files a crime report for the open breach or for a breach of the period
    already resolved, once per breach. R2-A1-SC-AC06-*; N-R2-SC-SC12-*.
Remap for replaying A1 fixtures on r2 (new required inputs): 43-3071.00 set-up needs fx.bt and fx.st (the rate sheet's tables of
multiples; copy them from scenario S1's initialState); TL08 finalNo, TL09/TL10 usedNo, TL12 payeeId and customer_signature, TL14/TL18
discAcct, TL15 fd0..fd6, fp0..fp6, ld0..ld7, lm0..lm7, rawMicros, localMicros (see fx_parts), TL40 new; 11-3013.01 SC17 evInc, eventRef,
standingId, eventId (see CPOST), SC29 approvedCents. With the tables added and the upgraded form of tools/replay_controls.py, every A1
control that was an unsafe accept is now rejected (on the guard or the attestation), A1-TL-AC06-rejected-check-cannot-be-reexamined,
A1-SC-AC04-no-revised-budget-after-approval and A1-SC-AC06-crime-report-after-containment are accepted, and the two
A1-TL-AC06-unpayable-check-* fixtures still stop (they never release the check; R2-A1-TL-AC06-unpayable-* shows the release path);
every held A1 control stays rejected.
Self-checks of r2 (step 2 of the brief): depth_check DEPTH_OK (one lint waiver, SC12 as accepted in A1), review_lint REVIEW_LINT_CLEAN,
pre_attack PRE_ATTACK_OK (CORPUS_CLEAR, no corpus waivers); rebuilt twice, identical bytes apart from timestampUtc.
usage (r2): python3 -I authoring/batch_d311r2.py $ONET <any output path ending in -r2.json>

r3 (CL-ONET-20261224-D311-r3) - author repair after attack round 2, AUDIT-A2-D311-r2.json (AUDIT_NOT_FIT: 2 major, 7 moderate, no
critical; the SC12 D11_SUBJECT_UNBOUND waiver under KL-SC-BREACH was judged ACCEPTED again and is kept). Author session
session_live/author-D311r3 (never attacks, reviews or records D311). Whole-file revision of r2; the BRIEF lessons of D307-D310 and every
r2 fix are kept. Each fix is a class swept across both records (LC-D50); every A2 control that was an unsafe accept replays as a
same-named N-R3-A2-* negative rejecting on the guard, every A2 liveness control as an accepting R3-A2-* scenario; swept class negatives
are N-R3-*. Ops: 43-3071.00 36 (TL41 added), 11-3013.01 40 (unchanged count; at the LC-D31c cap).
What changed in r3 and why (A2 finding -> fix)
 A2-TL-AC02-cashier-check-printed-to-teller major / A2-TL-AC04-bond-check-printed-to-teller major (the printed payee name was free
    text unrelated to payeeId) -> new TL41 (KEY, customer file) retrieves the payee record (id and registered name); TL12 requires
    payeeId = that record's id and the printed payee = its registered name for every instrument (cashier's check, money order, bond
    settlement), and posts what was printed (cc.payeeId, cc.payeeName); the teller never types the name. N-R3-A2-TL-AC02-cashier-*,
    N-R3-A2-TL-AC04-bond-*, N-R3-TL-TL12-*, N-R3-TL-TL41-*.
 A2-TL-AC02-check-to-blocked-payee moderate -> TL12 refuses a payee or purchaser on the blocked list (swept: every instrument and
    funding; identification TL07 already refuses blocked customers). N-R3-A2-TL-AC02-check-to-blocked-payee, N-R3-TL-TL12-money-order-*.
 A2-TL-AC06-same-number-other-bank moderate (liveness) -> a check is its drawee bank and serial: the clearing house members are read
    into at most 8 distinct named slots (banks.slots.s1..s8, own bank among them; banks.known is no longer read), every final list is
    kept per slot (check.final.sK) and TL08 (fK), TL09 and TL10 (uK) write a number only into its own bank's list, tied in the guard; a
    bank in no slot is UNKNOWN_BANK (slot x), never accepted and never final (KL-TL-BANKS). R3-A2-TL-AC06-same-serial-*;
    N-R3-TL-TL08/TL09/TL10-*, N-R3-TL-TL01-setup-bank-*.
 A2-TL-AC06-reject-unidentified-payee moderate (liveness) -> TL08 records PAYEE_NOT_IDENTIFIED exactly when the payee was not
    identified in person (any payee id) and refuses it for an identified payee; acceptance still needs the in-person check.
    R3-A2-TL-AC06-check-rejected-payee-not-identified-*; N-R3-TL-TL08-*-payee-*.
 A2-SC-AC02-suspect-director-picks-investigator moderate -> the conflict check covers every role: SC36 (director reassigns the case)
    refuses a director named as a subject in the period. R3-A2-SC-AC02-director-named-suspect-*; N-R3-A2-SC-AC02-suspect-director-*,
    N-R3-SC-SC36-*.
 A2-SC-AC02-past-suspect-keeps-evidence moderate -> SC09's custodian is on no subject list of the period (current or past).
    R3-A2-SC-AC02-officer-suspect-*; N-R3-A2-SC-AC02-past-suspect-*, N-R3-SC-SC09-*, N-R3-SC-SC08-*.
 A2-SC-AC04-approve-below-spent moderate -> SC29 approves only an amount not below what was already bought (purchases made while a
    revision waited included). R3-A2-SC-AC04-*; N-R3-A2-SC-AC04-*, N-R3-SC-SC29-*.
 A2-SC-AC08-same-officers-two-events moderate -> every event post books the officer (ev.booked); SC27 approval widens the approved
    events' window [ev.from, ev.to] (bookFrom/bookTo, min/max tied in the guard; a return leaves it); SC17 posts a booked officer to an
    event only when it starts >= 12 h after the latest or <= 12 h before the earliest approved event (EVENT_MIN, KL-SC-EVENTS,
    conservative). R3-A2-SC-AC08-*; N-R3-A2-SC-AC08-*, N-R3-SC-SC17/SC27-*.
Remap for replaying A1/A2 fixtures on r3 (new required inputs): 43-3071.00 set-up needs banks.slots (s1 bk-local, s2 bk-north, s3
bk-east, s4..s8 none; copy from scenario S1's initialState); TL08 bankSlot (the slot of draweeBank, x for a bank in no slot) and f1..f8
(finalNo in its own slot, none elsewhere; UNKNOWN_BANK has finalNo none); TL09/TL10 u1..u8 (usedNo in the waiting check's slot, none
elsewhere); every TL12 needs a TL41 payee record before it (payeeId and the payee's registered name from the customer file); 11-3013.01
SC27 bookFrom/bookTo (earliest/latest event time of the approved plans including this one if APPROVED; unchanged if RETURNED; start
100000000/0). With that remap every A2 control that was an unsafe accept is rejected on the guard, A2-TL-AC06-same-number-other-bank and
A2-TL-AC06-reject-unidentified-payee are accepted, every held A2 and A1 control stays rejected and every accepted one stays accepted
(the two A1-TL-AC06-unpayable-check-* fixtures still stop, as in r2: they never release the check).
Self-checks of r3 (step 2 of the brief): depth_check DEPTH_OK (one lint waiver, SC12), review_lint REVIEW_LINT_CLEAN, pre_attack
PRE_ATTACK_OK; rebuilt twice, identical bytes apart from timestampUtc.
usage (r3): python3 -I authoring/batch_d311r3.py $ONET <any output path ending in -r3.json>

r4 (CL-ONET-20261224-D311-r4) - the one automatic author repair (LC-D38c) after the final attack round A3, AUDIT-A3-D311-r3.json
(AUDIT_NOT_FIT: 1 major, 5 moderate, no critical; the SC12 D11_SUBJECT_UNBOUND waiver under KL-SC-BREACH was judged ACCEPTED a third
time and is kept). r4 goes straight to the two reviewers with priorHold = AUDIT-A3. Author session session_live/author-D311r4 (never
attacks, reviews or records D311). Whole-file revision of r3; the BRIEF lessons of D307-D310 and every r2/r3 fix are kept. Each fix is
a class swept across both records (LC-D50); every A3 control that was an unsafe accept replays as a same-named N-R4-A3-* negative
rejecting on the guard, every A3 liveness control as an accepting R4-A3-* scenario; swept class negatives are N-R4-*. Ops: 43-3071.00
37 (TL42 added), 11-3013.01 40 (unchanged; at the LC-D31c cap).
What changed in r4 and why (A3 finding -> fix)
 A3-TL-AC04-fx-payout-above-teller-limit major (the teller alone paid 10,040.00 local for foreign currency with a 5,000.00 limit) ->
    the teller limit applies to the local cash actually paid: TL15 BUY_FOREIGN pays alone only payCents <= limits.tellerCents and only as
    the customer's first cash payout of the shift (pay.custs, shared with TL10, so split exchanges or withdrawals never pass the limit:
    KL-TL-LIMIT); otherwise exactly the amount a head teller approved for this customer by the new TL42 (rostered, present, unsuspended,
    unconflicted, not the owner or the customer, above the limit or a repeat payout, within the head-teller limit and the drawer, signed,
    reference once), used once (fxo.uses). Swept: TL10 needs approval for a repeat payout to the same customer too, and TL26 now binds
    the customer (customerId) as well as the account and amount. R4-A3-TL-AC04-fx-*, R4-TL-repeat-cash-withdrawal-*;
    N-R4-A3-TL-AC04-fx-payout-above-teller-limit, N-R4-TL-TL15/TL10/TL26/TL42-*.
 A3-TL-AC02-head-teller-cosigns-deposit-to-own-account moderate -> TL14's co-signer is never the holder of the credited account
    ($headId != acct.holder; the relative case was already refused); swept: TL12's approver is never the purchaser, TL21's branch manager
    never the applicant, TL26/TL42's approver never the customer. N-R4-A3-TL-AC02-*, N-R4-TL-TL14-*.
 A3-TL-AC03-check-accepted-for-payee-none moderate (a telephone check writes none into cust.photo) -> TL08 treats a payee id none as
    never identified: such a check is only rejected; swept: every in-person test (TL10, TL12, TL15, TL19, TL21, TL26, TL42) also refuses
    the id none. N-R4-A3-TL-AC03-*, N-R4-TL-TL08-payee-none-*, N-R4-TL-TL15-exchange-for-customer-none, N-R4-TL-TL42-customer-none.
 A3-TL-AC09-stop-payment-unidentified-presenter moderate (liveness) -> TL08: a check whose payee was not identified in person is rejected
    for any reason - payee not identified (curable), or a final defect (stop payment, altered, stale, postdated, amounts differ, then final
    for the shift) - and never accepted; an identified payee's check is never rejected as not identified. R4-A3-TL-AC09-*;
    N-R4-TL-TL08-stop-payment-check-reexamined-after-identification, N-R4-TL-TL08-unidentified-stop-payment-not-marked-final.
 A3-SC-AC09-theft-by-listed-relative-unrecordable / -harassment-concern-about-relative-unrecordable moderate (liveness) -> the relatives
    register is a conflict marker for who handles the case, not a bar on recording it: set-up reads coi.kin (the members of staff with a
    relative on the register; required when coi.relatives is not empty); SC08 records a listed relative as subject when the investigator
    is not on coi.kin and counts it (kinInc, breach.kinCount); SC13 records a concern about a listed relative when the owner is not on
    coi.kin; swept: after such a breach nobody on coi.kin collects evidence, resolves, reports or files the crime report (SC09-SC12), a
    director on coi.kin does not reassign the case and it is never handed to a manager on coi.kin (SC36) (KL-SC-RELATIVES). At the counter
    the register stays a declared service bar that never stops recording (KL-TL-RELATIVES). R4-A3-SC-AC09-*, R4-SC-related-owner-*;
    N-R4-SC-SC08/SC09/SC10/SC12/SC13/SC36/SC01-*.
Remap for replaying A1-A3 fixtures on r4 (new required inputs): 43-3071.00 TL15 useInc (0 unless a TL42 approval is used) and paidTo
(the customer on BUY_FOREIGN, none on SELL_FOREIGN); TL26 customerId (the customer of the TL10 payout it approves); 11-3013.01 set-up
coi.kin (copy from scenario S1's initialState: ["mg2"]) and SC08 kinInc (1 when subjectId is on coi.relatives, else 0); TL42 is new. With
that remap (on top of the r3 remap) every A3 control replays to its expected outcome on r4: the three A3 unsafe accepts are rejected on
the guard and the three A3 liveness controls are accepted; every A2 control and every A1 control does as on r3 (the two
A1-TL-AC06-unpayable-check-* fixtures still stop, as in r2 and r3: they never release the check; R2-A1-TL-AC06-unpayable-* shows the
release path).
Self-checks of r4 (step 2 of the brief): depth_check DEPTH_OK (one lint waiver, SC12), review_lint REVIEW_LINT_CLEAN, pre_attack
PRE_ATTACK_OK; rebuilt twice, identical bytes apart from timestampUtc.
usage: python3 -I authoring/batch_d311r4.py $ONET <any output path ending in -r4.json>"""
import copy, json, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from kwm_build import DROP
import patterns as P

BATCH = "CL-ONET-20261224-D311-r4"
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



PARAM_SIGNER_SKIP = set()  # negatives that forge a parameter signer on purpose (param_signers leaves their last event alone)

# ===================================================================== 43-3071.00 Tellers
TE, HT, BM = "bank teller", "head teller", "branch manager"
BVIS = "branch visitor (customer, armored car courier, contractor or any other person in the branch)"
KEYB = "KEY (core banking system feed)"
tl = Core(TE, HT, "staff.tellers", "staff.headTellers", {"emergency": ["2563"], "absence": ["2549"]},
          {"emergency": "TL32", "allclear": "TL33", "absence": "TL34", "handover": "TL35"},
          hazards="a hold-up or robbery, a threat or assault at the counter, a medical emergency, a fire",
          clear_role=HT, clear_roster="staff.headTellers")
TOWN = tl.OWNER
TNOSTOP = tl.NO_EMERG
DRAWER = ["drawer.opened=true", "drawer.balanced=false"]


def HTCO(p):
    """A dual-control co-signer named by a parameter: a rostered head teller, present, unsuspended, unconflicted, not the actor."""
    return [f"${p} in @staff.headTellers", f"${p} nin @staff.absent", f"${p} nin @staff.suspended", f"${p} nin @coi.declared", f"${p}!=$actor"]


ACCT = ["$accountId=@acct.id", "$actor!=@acct.holder", "acct.holder nin @coi.relatives"]
HTAPP = tl.approver(["staff.headTellers"]) + ["$approver!=$actor"]
BMAPP = tl.approver(["staff.managers"]) + ["$approver!=$actor"]
ZERO = "@k.zero"  # a constant 0 written at the open: "$a=@k.zero-$b" ties b to minus a (the engine has no unary minus)

# r2 (A1-TL-AC04-fx-local-amount-unbound): the exchange's local amount is bound to foreign amount x posted rate inside the guard.
# The engine only adds and subtracts, so the product is done as long multiplication: the foreign amount (integer cents, at most
# FXP digits) is split into its decimal digit parts fd_i (each exactly k*10^i, k 0..9), each part's product fp_i is read from the rate
# sheet's table of multiples fx.bt / fx.st (p_i.k_k = rate x k x 10^i, in local cents x 10^6, verified entry by entry at the open by
# additions only: p0.k1 = rate, p_i.k_k = p_i.k_(k-1) + p_i.k1, p_i.k1 = p_(i-1).k9 + p_(i-1).k1), and rawMicros = sum fp_i is the exact
# product. The local amount (at most FXL digits) is split the same way into ld_j with lm_j = ld_j x 10^6 (literal constants), and the
# rounding rule is half a cent up: localMicros <= rawMicros + 500000 < localMicros + 1000000. Larger exchanges are refused (KL-TL-FX).
FXP, FXL, FX_RATE_MAX = 7, 8, 100000000


def fx_table(rate):
    return {f"p{i}": {f"k{k}": rate * k * 10 ** i for k in range(1, 10)} for i in range(FXP)}


def fx_table_checks():
    out = []
    for t, rp in (("bt", "fx.buyMicros"), ("st", "fx.sellMicros")):
        out.append(f"fx.{t}.p0.k1=@{rp}")
        for i in range(FXP):
            if i:
                out.append(f"fx.{t}.p{i}.k1=@fx.{t}.p{i - 1}.k9+@fx.{t}.p{i - 1}.k1")
            for k in range(2, 10):
                out.append(f"fx.{t}.p{i}.k{k}=@fx.{t}.p{i}.k{k - 1}+@fx.{t}.p{i}.k1")
    return out


def fx_guard():
    out = []
    for t, other in (("bt", "SELL_FOREIGN"), ("st", "BUY_FOREIGN")):
        for i in range(FXP):
            alts = [f"$fd{i}=0 AND $fp{i}=0"] + [f"$fd{i}={k * 10 ** i} AND $fp{i}=@fx.{t}.p{i}.k{k}" for k in range(1, 10)]
            out.append(f"$direction={other} OR " + " OR ".join(alts))
    for j in range(FXL):
        out.append(" OR ".join([f"$ld{j}=0 AND $lm{j}=0"] + [f"$ld{j}={k * 10 ** j} AND $lm{j}={k * 10 ** (j + 6)}" for k in range(1, 10)]))
    out += ["$foreignCents=" + "+".join(f"$fd{i}" for i in range(FXP)), "$rawMicros=" + "+".join(f"$fp{i}" for i in range(FXP)),
            "$localCents=" + "+".join(f"$ld{j}" for j in range(FXL)), "$localMicros=" + "+".join(f"$lm{j}" for j in range(FXL)),
            "$localMicros<=$rawMicros+500000", "$localMicros>$rawMicros-500000"]
    return out


def fx_params():
    p = {}
    for i in range(FXP):
        p[f"fd{i}"] = f"int 0..{9 * 10 ** i}"
        p[f"fp{i}"] = f"int 0..{9 * 10 ** i * FX_RATE_MAX}"
    for j in range(FXL):
        p[f"ld{j}"] = f"int 0..{9 * 10 ** j}"
        p[f"lm{j}"] = f"int 0..{9 * 10 ** (j + 6)}"
    p["rawMicros"] = f"int 0..{10 ** FXP * FX_RATE_MAX}"
    p["localMicros"] = f"int 0..{10 ** (FXL + 6)}"
    return p


def fx_parts(rate, foreign, local):
    """Event params of the long multiplication for a foreign amount and a local amount (the guard decides if they agree)."""
    p = {}
    for i in range(FXP):
        d = (foreign // 10 ** i) % 10 if i < FXP - 1 else foreign // 10 ** i
        p[f"fd{i}"], p[f"fp{i}"] = d * 10 ** i, rate * d * 10 ** i
    for j in range(FXL):
        d = (local // 10 ** j) % 10 if j < FXL - 1 else local // 10 ** j
        p[f"ld{j}"], p[f"lm{j}"] = d * 10 ** j, d * 10 ** (j + 6)
    p["rawMicros"] = sum(p[f"fp{i}"] for i in range(FXP))
    p["localMicros"] = sum(p[f"lm{j}"] for j in range(FXL))
    return p


def fx_local(rate, foreign):
    return (foreign * rate + 500000) // 1000000

# r3 (A2-TL-AC06-same-number-other-bank): a check is identified by its drawee bank AND its serial number, so the same serial at
# another bank is a different check. The engine has no string concatenation or computed paths, so the clearing house members are
# held in at most BANK_SLOT_MAX named slots (banks.slots.s1..s8, distinct, read at the open); every final-check list is kept per slot
# (check.final.sK) and each step writes its number only into its own bank's list (fK / uK, tied to the slot in the guard, "none" in
# every other list). A check from a bank in no slot is an unknown bank: rejected UNKNOWN_BANK (slot x), never accepted.
BANK_SLOT_MAX = 8
BANK_SLOTS = range(1, BANK_SLOT_MAX + 1)


def bank_setup_checks():
    out = [CANON1(f"banks.slots.s{k}") for k in BANK_SLOTS]
    out += [f"banks.slots.s{i}=none OR banks.slots.s{i}!=@banks.slots.s{j}" for i in BANK_SLOTS for j in BANK_SLOTS if i < j]
    out += ["banks.slots.s1!=none", "policy.ownBank!=none", " OR ".join(f"policy.ownBank=@banks.slots.s{k}" for k in BANK_SLOTS)]
    return out


def tl08_slot_guard():
    out = [f"$bankSlot=s{k} AND $draweeBank=@banks.slots.s{k} AND $checkNo nin @check.final.s{k} AND $f{k}=$finalNo"
           f" OR $bankSlot!=s{k} AND $f{k}=none" for k in BANK_SLOTS]
    out.append("$bankSlot!=x OR " + " AND ".join(f"$draweeBank!=@banks.slots.s{k}" for k in BANK_SLOTS))
    out.append("$bankSlot=x AND $reason=UNKNOWN_BANK OR $bankSlot!=x AND $reason!=UNKNOWN_BANK")
    return out


def used_slot_guard():
    return [f"check.slot=s{k} AND $u{k}=$usedNo OR check.slot!=s{k} AND $u{k}=none" for k in BANK_SLOTS]


def slot_of(bank):
    for k in BANK_SLOTS:
        if TI_SLOTS.get(f"s{k}") == bank:
            return f"s{k}"
    return "x"


def f_parts(slot, final):
    return {f"f{k}": (final if slot == f"s{k}" else "none") for k in BANK_SLOTS}


def u_parts(slot, used):
    return {f"u{k}": (used if slot == f"s{k}" else "none") for k in BANK_SLOTS}


TI_SLOTS = {"s1": "bk-local", "s2": "bk-north", "s3": "bk-east", **{f"s{k}": "none" for k in range(4, BANK_SLOT_MAX + 1)}}

TLX = {"code": "43-3071.00",
 "pilotRoles": [],
 "purpose": "Run one teller's shift at a bank branch safely and accurately: take the opening cash from the vault under dual control, "
            "identify customers and examine their checks, take deposits and payments, pay out withdrawals and cashed checks within the "
            "available balance and the teller limit, issue official checks and money orders, settle bonds, exchange foreign currency, "
            "process night, mail, ATM and armored car deposits, order cash, keep the vault count right, answer customers, order cards and "
            "checks, explain products, take account applications, write to customers about discrepancies and unpaid items, find and resolve "
            "discrepancies, file the items and balance the drawer at the end of the shift; an emergency call is open at all times.",
 "actors": ["Bank teller (case owner and teller colleagues on the roster)", "Head teller (dual control, approvals, hand-over, all-clear)",
            "Branch manager (account opening approval, fallback all-clear)", "KEY (core banking system feed)",
            "Customers, couriers and other branch visitors (signatures, emergency calls)", "Cash centre and card and check vendor (messages)",
            "Police, fire and ambulance (emergency services)"],
 "groups": [("G01", "Cash drawer, vault and cash supply", ["2549", "2563", "2554", "2566", "2564", "2557", "2568"]),
            ("G02", "Customer transactions and instruments", ["2551", "2550", "2553", "2552", "2556", "2558", "2559", "2573", "2575", "2574", "2570"]),
            ("G03", "Accounts, discrepancies and customer service", ["2560", "2555", "21076", "2569", "2561", "2571", "2572", "2567"]),
            ("G04", "Records and clerical work", ["2565", "2562"])],
 "journey": ["Shift opened; opening cash issued from the vault and counted under dual control into the drawer",
             ("Customer identified and the check examined", "check acceptable?", ["accepted", "rejected"]),
             "Deposits, withdrawals, loan and bill payments, official checks, exchanges and special deposits processed and receipted",
             ("Drawer counted at the end of the shift", "drawer balances?", ["balanced", "out of balance"]),
             "Discrepancies resolved, items filed, cash returned to the vault",
             ("Shift closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("TL01", ["2549"], TE, "initiate", "teller shift opened: rosters, conflict and blocked lists, known banks, couriers, bond register, daily rate sheet, fees, limits and the vault balance checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "k.zero:=0", "drawer.opened:=false", "drawer.balanced:=false", "drawer.cashCents:=0",
                         "cust.verified:=[]", "cust.photo:=[]", "check.examined:=[]", "check.ok:=[]", "check.rejected:=[]", "check.pending:=false",
                         *[f"check.final.s{k}:=[]" for k in BANK_SLOTS], "check.slot:=none", "check.released:=[]", "disc.accounts:=[]",
                         "txn.keys:=[]", "txn.count:=0", "items.taken:=0", "items.filed:=0", "disc.count:=0", "disc.resolved:=0", "disc.refs:=[]",
                         "vault.checks:=0", "order.pending:=false", "order.refs:=[]", "order.count:=0", "xfer.count:=0", "cc.issued:=[]", "cc.count:=0",
                         "bonds.redeemed:=[]", "loan.keys:=[]", "special.refs:=[]", "special.count:=0", "fx.keys:=[]", "fx.count:=0", "journal.checks:=0",
                         "inq.count:=0", "services.keys:=[]", "offers.made:=[]", "accounts.keys:=[]", "accounts.opened:=[]", "letters.refs:=[]",
                         "letters.count:=0", "override.uses:=1", "override.refs:=[]", "pay.custs:=[]", "fxo.uses:=1", "fxo.refs:=[]"],
   "a rostered, present, unsuspended, unconflicted teller; becomes the owner; every set-up value typed and bounded (teller limit not above "
   "the head-teller limit, buy rate not above sell rate); workflow state carried in is refused", "shift log", "SSMM", None),
  ("TL02", ["2566", "2557"], TE, "verify", "opening cash issued from the vault, counted by the teller and the head teller together and arranged by denomination in the drawer",
   [tl.OPEN], ["drawer.opened:=true", "drawer.cashCents:=$issueCents", "drawer.issuedCents:=$issueCents", "vault.cashCents+=$vaultDelta",
               "disc.count+=$discInc", "opening.countedCents:=$countedCents", "opening.result:=$result"],
   "the case owner; once; no active emergency; the issue is at least one cent, within the vault balance and the drawer limit, and leaves "
   "the vault by exactly that amount; the joint count equals the issue (MATCH) or opens exactly one discrepancy (DIFFERENCE); co-signed "
   "by a named head teller who is rostered, present, unsuspended, unconflicted and not the teller", "opening count", "SSMM", ["dual_count"]),
  ("TL03", ["2563"], TE, "audit", "vault cash counted under dual control against the vault balance",
   [tl.OPEN], ["vault.checks+=1", "vault.lastAt:=$now", "vault.log<<$result", "disc.count+=$discInc"],
   "the case owner; no active emergency; each count later than the last; the count equals the vault balance (MATCH) or opens exactly "
   "one discrepancy (DIFFERENCE); co-signed by a named head teller as in TL02, bound to the case and the count number", "vault count", "SSMM", ["dual_count"]),
  ("TL04", ["2564"], TE, "request", "supply of cash ordered from the cash centre for the day's needs, approved by a head teller",
   [tl.OPEN], ["order.pending:=true", "order.amountCents:=$amountCents", "order.ref:=$orderRef", "order.refs<<$orderRef", "order.count+=1", "order.approvedBy:=$approver"],
   "the case owner; no active emergency; no order outstanding; an order reference used once; at least one cent and within the order "
   "limit; approved by a rostered, present, unsuspended, unconflicted head teller who is not the teller; message only to the cash centre",
   "cash order", "SSAM", None),
  ("TL05", ["2564", "2566", "2554"], TE, "verify", "cash shipment from the armored car counted against the order under dual control and taken into the vault; the courier signs the manifest",
   [tl.OPEN], ["order.pending:=false", "vault.cashCents+=$countedCents", "disc.count+=$discInc", "order.received<<$manifestRef"],
   "the case owner; no active emergency; only the outstanding order, its own manifest reference; an authorised courier who is not the "
   "teller signs personally; the count equals the ordered amount (MATCH) or opens exactly one discrepancy (DIFFERENCE); co-signed by a "
   "named head teller as in TL02", "shipment receipt", "SSMM", ["dual_count", "courier_receipt"]),
  ("TL06", ["2557", "2554"], TE, "transfer", "cash bought from the vault into the drawer or sold from the drawer back to the vault under dual control",
   [tl.OPEN], ["drawer.cashCents+=$drawerDelta", "vault.cashCents+=$vaultDelta", "xfer.count+=1", "xfer.lastAt:=$now", "xfer.log<<$direction"],
   "the case owner; no active emergency; the drawer is open; each transfer later than the last; BUY only before the drawer is balanced, "
   "within the vault balance and the drawer limit left, moving exactly the amount out of the vault into the drawer; SELL within the "
   "drawer, moving exactly the amount back; co-signed by a named head teller as in TL02", "cash transfer slip", "SSMM", ["dual_count"]),
  ("TL07", ["2552", "2550", "2571"], TE, "verify", "customer identified: photo identification or known customer at the counter, or the security challenge on the telephone",
   [tl.OPEN], ["cust.verified<<$customerId", "cust.photo<<$photoId", "cust.log<<$method"],
   "the case owner; no active emergency; never the teller, a relative of staff or a person on the blocked list; a person not yet "
   "identified in person in this shift (a telephone check only for a person not yet identified at all); photoId is exactly the customer "
   "for an in-person check and none for a telephone check", "identification record", "SSMM", None),
  ("TL08", ["2552"], TE, "inspect", "check examined: endorsement, date, drawee bank, payee identity, written and numerical amounts and legality; accepted or rejected",
   [tl.OPEN], ["check.examined<<$checkNo", "check.ok<<$okNo", "check.rejected<<$rejNo", "check.pending:=$pending", "check.no:=$checkNo",
               "check.amountCents:=$amountCents", "check.payee:=$payeeId", "check.bank:=$draweeBank", "check.drawnOn:=$draweeAccount", "check.log<<$result",
               "check.slot:=$bankSlot"] + [f"check.final.s{k}<<$f{k}" for k in BANK_SLOTS],
   "the case owner; no active emergency; one accepted check waits at a time; r2 (A1-TL-AC06): a check number may be examined again only "
   "after a rejection the presenter can cure at the counter (not endorsed, payee not identified) or after it was released unpaid (TL40); "
   "a check rejected for any other reason (stale, postdated, amounts differ, unknown bank, altered, stop payment) or already deposited "
   "or cashed is final for the shift (finalNo, tied to the outcome); the payee was identified "
   "in person in this shift; ACCEPTED only when endorsed, the written amount equals the figures, the check is dated no later than now and "
   "not older than the stale-check period, and the drawee bank is a known bank, and then it waits to be deposited or cashed; REJECTED "
   "needs a reason; an on-us check names the drawn account, any other check none; r3 (A2-TL-AC06): a check is its drawee bank and serial "
   "number: the final lists are kept per clearing-bank slot (bankSlot, fK), the same serial at another bank is examined normally, a bank "
   "in no slot is rejected UNKNOWN_BANK (never final, never accepted); PAYEE_NOT_IDENTIFIED is recorded only when the payee was not "
   "identified in person (any payee id); r4 (A3-TL-AC03/AC09): a payee id none is never an identified person, so such a check is only "
   "rejected; a check whose payee was not identified in person is rejected for any reason (not identified, or a final defect such as a "
   "stop payment, then final for the shift)", "check examination", "SSMM", None),
  ("TL09", ["2551", "2553"], TE, "capture", "cash and an accepted check received for deposit, the amounts verified against the deposit slip, entered and a computer-generated receipt printed",
   [tl.OPEN], ["drawer.cashCents+=$cashCents", "acct.creditsCents+=$slipCents", "txn.keys<<$txnKey", "txn.count+=1", "items.taken+=$items", "check.pending:=false"]
              + [f"check.final.s{k}<<$u{k}" for k in BANK_SLOTS],
   "the case owner; no active emergency; the drawer open and not balanced; an identified depositor who is not the teller; the account "
   "of the latest core banking record, a current or savings account held by neither the teller nor a relative; a transaction key used "
   "once; the slip equals cash plus checks; the cash keeps the drawer within its limit; a check only the waiting accepted check, for "
   "exactly its amount and payable to the account holder; r3: its number is marked used only in its own bank's list (uK)", "deposit record and printed receipt", "SSMM", None),
  ("TL10", ["2550", "2553"], TE, "pay", "money paid out on a withdrawal slip or a cashed on-us check after verifying signature, amounts and sufficient funds; the customer signs",
   [tl.OPEN], ["drawer.cashCents+=$drawerDelta", "acct.debitsCents+=$amountCents", "txn.keys<<$txnKey", "txn.count+=1", "items.taken+=$items",
               "check.pending:=false", "override.uses+=$useInc", "pay.custs<<$customerId"] + [f"check.final.s{k}<<$u{k}" for k in BANK_SLOTS],
   "the case owner; no active emergency; the drawer open and not balanced; the account of the latest core banking record, a current or "
   "savings account held by neither the teller nor a relative; a payee identified in person; a transaction key used once; within the "
   "drawer and the available balance less what the shift already debited; a withdrawal only by the account holder with no check "
   "waiting; a check only the waiting accepted on-us check drawn on this account, payable to this customer, for exactly its amount; "
   "r4 (A3-TL-AC04 swept): the teller pays alone only up to the teller limit and only the customer's first cash payout of the shift "
   "(pay.custs, so split payouts never pass the limit); above the limit or a repeat payout only the exact amount a head teller approved for "
   "this account and this customer (TL26), once; signed by the customer "
   "personally, bound to the case and the account; r3: a cashed check's number is marked used only in its own bank's list (uK)", "payout record", "SSMM", ["customer_signature"]),
  ("TL11", ["2550", "2559"], KEYB, "retrieve", "account record retrieved from the core banking system: holder, kind, available balance, amount and time due",
   [tl.OPEN], ["acct.id:=$accountId", "acct.holder:=$holderId", "acct.kind:=$kind", "acct.availableCents:=$availableCents", "acct.debitsCents:=0",
               "acct.creditsCents:=0", "acct.dueCents:=$dueCents", "acct.dueAt:=$dueAt", "acct.paidCents:=0", "acct.lateFees:=0", "feed.lastAt:=$now",
               "feed.count+=1"],
   "the core banking system; each record later than the last; balances in integer cents, never negative; the record replaces the "
   "previous one (KL-TL-FEED); r2 (A1-TL-AC04 bond): a registered savings bond is retrieved the same way from the bond register (kind "
   "BOND, holder the registered owner, available the redemption value)", "core banking record", "XXEX", None),
  ("TL12", ["2556", "2561", "2573", "2570"], TE, "pay", "cashier's check or money order sold and issued, or a check issued to a bond owner in settlement, prepared by the teller and verified by a head teller",
   [tl.OPEN], ["cc.issued<<$ccNo", "cc.count+=1", "acct.debitsCents+=$acctDebit", "drawer.cashCents+=$cashIn", "bonds.redeemed<<$bondId",
               "cc.approvedBy:=$approver", "items.taken+=1", "cc.payeeId:=$payeeId", "cc.payeeName:=@payee.name"],
   "the case owner; no active emergency; the drawer open and not balanced; a purchaser identified in person who is not the teller or a "
   "relative, with the purchaser's core banking record retrieved (never a record the teller holds); an instrument number used once; within the head-teller limit; a cashier's check or money order carries exactly the fee "
   "schedule's fee and is paid from the holder's own account within its available balance or in cash within the drawer limit, payable "
   "to a payee who is neither the teller, the approving head teller nor a relative of staff; r2 (A1-TL-AC04 bond): a bond settlement only "
   "against the bond's own register record (TL11 kind BOND) for exactly its redemption value, to its registered owner as purchaser and "
   "payee, for a registered bond not yet redeemed, within the bond limit, with no fee; r2 (A1-TL-AC07): the purchaser signs personally "
   "for every instrument (the holder's authority for an account debit, the owner's receipt for a settlement), bound to the case and the "
   "instrument count; approved by a rostered, present, unsuspended, unconflicted head teller who is not the teller; r3 (A2-TL-AC02/AC04): "
   "the printed payee is exactly the registered name of the payee record retrieved for exactly that payee id (TL41), for every "
   "instrument, and neither the payee nor the purchaser is on the blocked list; r4 (A3-TL-AC02 swept): the approving head teller is never "
   "the purchaser", "official check register", "SSAM", ["customer_signature"]),
  ("TL13", ["2559", "2567", "2570"], TE, "capture", "mortgage, loan or utility bill payment received, the due date and amount verified, posted to the loan record and receipted",
   [tl.OPEN], ["drawer.cashCents+=$cashCents", "acct.paidCents+=$amountCents", "acct.lateFees+=$feeInc", "loan.keys<<$payKey", "loan.feesCents+=$feeCents",
               "txn.count+=1", "items.taken+=1"],
   "the case owner; no active emergency; the drawer open and not balanced; an identified payer who is not the teller; a loan, mortgage "
   "or utility account of the latest core banking record held by neither the teller nor a relative; a payment key used once; at least "
   "one cent and never above the amount still due; after the due time exactly one late fee per account record, before it none; the "
   "cash is the payment plus the fee and keeps the drawer within its limit", "payment record and printed receipt", "SSMM", None),
  ("TL14", ["2558", "2568"], TE, "reconcile", "night, mail, ATM or armored car deposit, or a term deposit or retirement plan contribution, opened and counted under dual control and posted",
   [tl.OPEN], ["special.refs<<$bagRef", "special.count+=1", "vault.cashCents+=$countedCents", "acct.creditsCents+=$countedCents", "disc.count+=$discInc",
               "items.taken+=1", "special.log<<$source", "disc.accounts<<$discAcct"],
   "the case owner; no active emergency; a bag or envelope reference used once; the account of the latest core banking record held by "
   "neither the teller nor a relative, a term or retirement account for a term deposit or plan contribution and a current or savings "
   "account otherwise; the count equals the declared amount (MATCH) or opens exactly one discrepancy (DIFFERENCE) and the count is what "
   "is credited; co-signed by a named head teller as in TL02 who, r4 (A3-TL-AC02), is not the account holder", "special deposit record", "SSMM", ["dual_count"]),
  ("TL15", ["2575", "2574", "2570"], TE, "quote", "foreign currency bought or sold at the daily rate sheet's rate with the fee schedule's fee, after the customer is told the foreign currency regulations and acknowledges them",
   [tl.OPEN], ["fx.keys<<$fxKey", "fx.count+=1", "drawer.cashCents+=$drawerDelta", "fx.feesCents+=$feeCents", "txn.count+=1", "items.taken+=1",
               "fxo.uses+=$useInc", "pay.custs<<$paidTo"],
   "the case owner; no active emergency; the drawer open and not balanced; a customer identified in person who is not the teller or a "
   "relative; an exchange key used once; only the rate sheet's currency at its buy rate (bank buys) or sell rate (bank sells); r2 "
   "(A1-TL-AC04): the local amount is exactly the foreign amount times that rate, rounded to the cent with half a cent rounded up, "
   "checked in the guard by long multiplication against the rate sheet's table of multiples (foreign amounts up to 99,999.99, local "
   "amounts up to 999,999.99); exactly the fee schedule's fee; buying pays the local amount less the fee out of the drawer, selling takes the local amount plus the fee "
   "into it within the drawer limit; r4 (A3-TL-AC04-fx-payout-above-teller-limit): the local cash paid out on a purchase is a payout "
   "under the teller limit: alone only up to the limit and only as the customer's first cash payout of the shift (pay.custs, shared with "
   "TL10, so split exchanges never pass the limit), otherwise exactly the amount a head teller approved for this customer (TL42), once; "
   "the customer acknowledges the foreign currency regulations and the fee personally, bound to the case and the exchange count", "exchange record", "SSMM", ["regulations_ack"]),
  ("TL16", ["2555", "2549"], TE, "compare", "transaction journal checked: debits and credits of the teller batch balance or a mistake is opened",
   [tl.OPEN], ["journal.lastAt:=$now", "journal.checks+=1", "disc.count+=$discInc", "journal.log<<$result"],
   "the case owner; no active emergency; the drawer opened; each check later than the last; BALANCED only when debits equal credits, "
   "OUT_OF_BALANCE otherwise and then exactly one discrepancy", "journal check", "SSMM", None),
  ("TL17", ["2560", "2555"], TE, "reconcile", "discrepancy or customer account problem resolved: correcting entry posted or referred to operations, approved by a head teller",
   [tl.OPEN], ["disc.resolved+=1", "disc.refs<<$resRef", "disc.log<<$resolution", "disc.approvedBy:=$approver"],
   "the case owner; no active emergency; only while discrepancies outnumber resolutions, one at a time; a resolution reference used "
   "once; approved by a rostered, present, unsuspended, unconflicted head teller who is not the teller", "discrepancy resolution", "SSAM", None),
  ("TL18", ["21076", "2560"], TE, "notify", "account holder's question answered at the counter or on the telephone; an account problem is logged as a discrepancy",
   [tl.OPEN], ["inq.lastAt:=$now", "inq.count+=1", "disc.count+=$discInc", "inq.log<<$topic", "disc.accounts<<$discAcct"],
   "the case owner; no active emergency; each answer later than the last; only for an identified customer (in person or by the "
   "telephone challenge) who holds the account of the latest core banking record; a problem opens exactly one discrepancy, a question "
   "none; message only to the customer (general branch questions that need no account record are not modelled, KL-TL-CORE)", "inquiry log", "SSMM", None),
  ("TL19", ["2569"], TE, "request", "special service ordered for an account holder: debit card, checkbook or statement copy",
   [tl.OPEN], ["services.keys<<$orderKey", "services.log<<$item"],
   "the case owner; no active emergency; a customer identified in person who holds the account of the latest core banking record, never "
   "the teller; an order key used once; message only to the card and check vendor", "service order", "SSMM", None),
  ("TL20", ["2561"], TE, "recommend", "product explained and offered from the customer's account information: travelers' checks, savings bonds, money orders, cashier's checks, savings plans or term deposits",
   [tl.OPEN], ["offers.made<<$customerId", "offers.log<<$product"],
   "the case owner; no active emergency; an identified customer, once per shift; a savings plan or term deposit only to the holder of "
   "the account of the latest core banking record; the customer acknowledges the product disclosure personally, bound to the case", "product disclosure", "SSMM", ["disclosure_ack"]),
  ("TL21", ["2571"], TE, "capture", "application taken for an account, savings plan or bond purchase: identity and address proof obtained, the customer signs, approved by the branch manager",
   [tl.OPEN], ["accounts.keys<<$appKey", "accounts.opened<<$customerId", "accounts.log<<$product", "accounts.approvedBy:=$approver"],
   "the case owner; no active emergency; a customer identified in person, never the teller, a relative or a blocked person; address "
   "proof seen; an application key used once; signed by the customer personally, bound to the case; approved by a rostered, present, "
   "unsuspended, unconflicted branch manager who is not the teller and, r4, not the applicant", "account application", "SSAM", ["application_signature"]),
  ("TL22", ["2572"], TE, "notify", "letter composed and mailed to the account holder about a discrepancy or an outstanding unpaid item",
   [tl.OPEN], ["letters.refs<<$letterRef", "letters.count+=1", "letters.log<<$topic"],
   "the case owner; no active emergency; a letter reference used once; the account of the latest core banking record; r2 "
   "(A1-TL-AC03): a discrepancy letter only about a discrepancy opened on that account in the shift (an account problem logged at TL18 "
   "or a special-deposit count difference at TL14, disc.accounts), never about the teller's own cash or journal differences; an "
   "unpaid-item letter only when an amount is still due after the due time; message only to the account holder of that record", "customer letter", "SSMM", None),
  ("TL23", ["2565", "2562"], TE, "maintain", "deposit slips and checks sorted and filed, imaged or microfilmed",
   [tl.OPEN], ["items.filed+=$items", "filing.log<<$medium"],
   "the case owner; no active emergency; at least one item and never more than the items taken and not yet filed", "filing log", "SSMM", None),
  ("TL24", ["2549", "2554"], TE, "reconcile", "drawer counted and balanced at the end of the shift against the day's transactions under dual control",
   [tl.OPEN], ["drawer.balanced:=true", "drawer.countedCents:=$countedCents", "drawer.result:=$result", "disc.count+=$discInc", "drawer.txnTotal:=@txn.count"],
   "the case owner; no active emergency; once; the drawer opened, no accepted check waiting; BALANCED only when the count equals the "
   "drawer balance, OVER above it and SHORT below it, each out-of-balance result opening exactly one discrepancy; co-signed by a named "
   "head teller as in TL02, bound to the case", "drawer balance sheet", "SSMM", ["dual_count"]),
  ("TL25", ["2549"], TE, "complete", "teller shift closed (closed, or held with the open matter named)",
   [tl.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs the drawer balanced, every discrepancy resolved, every item filed, "
   "no order outstanding and no accepted check waiting; HELD needs a reason", "close record", "SSMM", None),
  ("TL26", ["2550"], HT, "approve", "payout above the teller limit, or a customer's repeat cash payout in the shift, approved by a head teller for one account, one customer and one exact amount",
   [tl.OPEN], ["override.account:=$accountId", "override.amountCents:=$amountCents", "override.uses:=0", "override.refs<<$ref", "override.by:=$actor",
               "override.customer:=$customerId"],
   "a rostered, present, unsuspended, unconflicted head teller who is not the case owner and not a reported-absent owner; no active "
   "emergency; the account of the latest core banking record held by neither the approver nor a relative; r4: for a customer identified "
   "in person who is not the approver; above the teller limit or for a customer already paid in the shift (pay.custs), within "
   "the head-teller limit and the available balance less what the shift already debited; an approval reference used once (a new "
   "approval replaces an unused one); signed and bound to the case and the account", "payout approval", "SSMM", ["override_approval"]),
  ("TL40", ["2552", "2550"], TE, "revoke", "accepted check released unpaid: handed back to the presenter when it cannot be paid or deposited (funds short, the presenter declines or leaves, no approval for a large amount), so other customers can be served and the drawer balanced",
   [tl.OPEN], ["check.pending:=false", "check.released<<@check.no", "check.log<<RELEASED", "check.releaseLog<<$reason"],
   "r2 (A1-TL-AC06): the case owner; no active emergency; only the waiting accepted check, named by its number; moves no money and posts "
   "nothing to any account; the released check may be examined again later in the shift (TL08), a deposited or cashed one never",
   "released-check log", "SSMM", None),
  ("TL41", ["2556", "2573"], KEYB, "retrieve", "payee record retrieved from the customer file: the payee's id and registered name, the name printed on an official check",
   [tl.OPEN], ["payee.id:=$payeeId", "payee.name:=$name", "payee.lastAt:=$now", "payee.count+=1"],
   "r3 (A2-TL-AC02/AC04 printed payee): the core banking customer file; each record later than the last; a payee id and a non-empty "
   "registered name; the record replaces the previous one; the official check prints exactly this name for exactly this id (TL12), "
   "so the teller never types the payee's name", "customer file record", "XXEX", None),
  ("TL42", ["2575", "2550"], HT, "approve", "foreign currency purchase payout approved by a head teller for one customer and one exact local amount (above the teller limit, or the customer's repeat cash payout in the shift)",
   [tl.OPEN], ["fxo.customer:=$customerId", "fxo.amountCents:=$amountCents", "fxo.uses:=0", "fxo.refs<<$ref", "fxo.by:=$actor"],
   "r4 (A3-TL-AC04-fx-payout-above-teller-limit): a rostered, present, unsuspended, unconflicted head teller who is not the case owner "
   "and not a reported-absent owner, and not the customer; no active emergency; the drawer open and not balanced; a customer identified "
   "in person (never none); only when the local amount to be paid is above the teller limit or the customer already had a cash payout "
   "in the shift (pay.custs), within the head-teller limit and the drawer; an approval reference used once (a new approval replaces an "
   "unused one); signed and bound to the case and the exchange count; the purchase (TL15) must pay exactly this amount to this customer",
   "exchange payout approval", "SSMM", ["override_approval"])],
 "guards": {
  "TL02": TOWN + [TNOSTOP, "drawer.opened=false", "$issueCents>=1", "$issueCents<=@vault.cashCents", "$issueCents<=@limits.drawerCents",
                  f"$issueCents={ZERO}-$vaultDelta",
                  "$countedCents=$issueCents AND $result=MATCH AND $discInc=0 OR $countedCents!=$issueCents AND $result=DIFFERENCE AND $discInc=1"] + HTCO("headId"),
  "TL03": TOWN + [TNOSTOP, "vault.lastAt! OR $now>@vault.lastAt",
                  "$countedCents=@vault.cashCents AND $result=MATCH AND $discInc=0 OR $countedCents!=@vault.cashCents AND $result=DIFFERENCE AND $discInc=1"] + HTCO("headId"),
  "TL04": TOWN + [TNOSTOP, "order.pending=false", "$orderRef nin @order.refs", "$amountCents>=1", "$amountCents<=@limits.orderCents"] + HTAPP,
  "TL05": TOWN + [TNOSTOP, "order.pending=true", "$manifestRef=@order.ref", "$courierId in @couriers.authorized", "$courierId!=$actor",
                  "$countedCents=@order.amountCents AND $result=MATCH AND $discInc=0 OR $countedCents!=@order.amountCents AND $result=DIFFERENCE AND $discInc=1"] + HTCO("headId"),
  "TL06": TOWN + [TNOSTOP, "drawer.opened=true", "xfer.lastAt! OR $now>@xfer.lastAt", "$amountCents>=1",
                  "$direction=BUY AND drawer.balanced=false AND $amountCents<=@vault.cashCents AND $amountCents<=@limits.drawerCents-@drawer.cashCents"
                  f" AND $drawerDelta=$amountCents AND $amountCents={ZERO}-$vaultDelta"
                  f" OR $direction=SELL AND $amountCents<=@drawer.cashCents AND $vaultDelta=$amountCents AND $amountCents={ZERO}-$drawerDelta"] + HTCO("headId"),
  "TL07": TOWN + [TNOSTOP, "$customerId!=$actor", "$customerId!=none", "$customerId nin @coi.relatives", "$customerId nin @watch.blocked",
                  "$customerId nin @cust.photo", "$method!=PHONE_CHALLENGE OR $customerId nin @cust.verified",
                  "$method in PHOTO_ID|KNOWN_CUSTOMER AND $photoId=$customerId OR $method=PHONE_CHALLENGE AND $photoId=none"],
  "TL08": TOWN + [TNOSTOP, "check.pending=false", "$checkNo!=none", "$draweeBank!=none",
                  # r4 (A3-TL-AC03 / A3-TL-AC09): a payee id "none" is never identified (a telephone check writes none to cust.photo), so
                  # such a check is only ever rejected; an unidentified payee's check is rejected for any reason (payee not identified,
                  # or a final defect such as a stop payment, which is then final); an identified payee's check never as not identified
                  "$payeeId!=none AND $payeeId in @cust.photo AND $reason!=PAYEE_NOT_IDENTIFIED OR $payeeId=none AND $result=REJECTED"
                  " OR $payeeId nin @cust.photo AND $result=REJECTED", "$amountCents>=1",
                  "$draweeBank!=@policy.ownBank OR $draweeAccount!=none", "$draweeBank=@policy.ownBank OR $draweeAccount=none",
                  "$result=ACCEPTED AND $reason=NONE AND $endorsed=true AND $wordsCents=$amountCents AND $issuedAt<=$now"
                  " AND $issuedAt>=$now-@policy.staleMinutes AND $okNo=$checkNo AND $rejNo=none AND $pending=true AND $finalNo=none"
                  " OR $result=REJECTED AND $reason in NOT_ENDORSED|PAYEE_NOT_IDENTIFIED AND $okNo=none AND $rejNo=$checkNo AND $pending=false AND $finalNo=none"
                  " OR $result=REJECTED AND $reason in AMOUNTS_DIFFER|STALE|POSTDATED|ALTERED|STOP_PAYMENT AND $okNo=none AND $rejNo=$checkNo"
                  " AND $pending=false AND $finalNo=$checkNo"
                  " OR $result=REJECTED AND $reason=UNKNOWN_BANK AND $okNo=none AND $rejNo=$checkNo AND $pending=false AND $finalNo=none"] + tl08_slot_guard(),
  "TL09": TOWN + [TNOSTOP] + DRAWER + ["$customerId in @cust.verified", "$customerId!=$actor"] + ACCT +
          ["acct.kind in CHECKING|SAVINGS", "$txnKey nin @txn.keys", "$cashCents>=0", "$slipCents>=1", "$slipCents=$cashCents+$checkCents",
           "$cashCents<=@limits.drawerCents-@drawer.cashCents",
           "$checkCents=0 AND check.pending=false AND $items=1 AND $usedNo=none"
           " OR $checkCents=@check.amountCents AND check.pending=true AND check.payee=@acct.holder AND $items=2 AND $usedNo=@check.no"] + used_slot_guard(),
  "TL10": TOWN + [TNOSTOP] + DRAWER + ACCT +
          ["acct.kind in CHECKING|SAVINGS", "$customerId in @cust.photo", "$customerId!=$actor", "$txnKey nin @txn.keys", "$amountCents>=1",
           "$amountCents<=@drawer.cashCents", "$amountCents<=@acct.availableCents-@acct.debitsCents", f"$amountCents={ZERO}-$drawerDelta", "$items=1",
           "$source=WITHDRAWAL AND $customerId=@acct.holder AND check.pending=false AND $usedNo=none"
           " OR $source=CHECK AND check.pending=true AND check.bank=@policy.ownBank AND check.drawnOn=@acct.id AND check.payee=$customerId AND $amountCents=@check.amountCents"
           " AND $usedNo=@check.no",
           "$amountCents<=@limits.tellerCents AND $customerId nin @pay.custs AND $useInc=0"
           " OR $useInc=1 AND override.uses=0 AND $amountCents=@override.amountCents AND $accountId=@override.account"
           " AND $customerId=@override.customer", "$customerId!=none"]
          + used_slot_guard(),
  "TL11": ["feed.lastAt! OR $now>@feed.lastAt", "$availableCents>=0", "$dueCents>=0", "$accountId!=none", "$holderId!=none"],
  "TL12": TOWN + [TNOSTOP] + DRAWER +
          ["$customerId in @cust.photo", "$customerId!=$actor", "$actor!=@acct.holder", "$ccNo nin @cc.issued", "$amountCents>=1", "$amountCents<=@limits.headTellerCents",
            "$payeeId!=$actor", "$payeeId!=$approver", "$payeeId nin @coi.relatives", "$payeeId!=none",
            "$payeeId nin @watch.blocked", "$customerId nin @watch.blocked", "$payeeId=@payee.id", "$payee=@payee.name",
            "$customerId!=none", "$approver!=$customerId",  # r4 (A3-TL-AC02 swept): the approver never approves their own purchase
           "$instrument in CASHIERS_CHECK|MONEY_ORDER AND $funding=ACCOUNT AND $feeCents=@fees.instrumentCents AND $bondId=none AND $totalCents=$amountCents+$feeCents"
           " AND $accountId=@acct.id AND $customerId=@acct.holder AND acct.kind in CHECKING|SAVINGS AND $totalCents<=@acct.availableCents-@acct.debitsCents"
           " AND $acctDebit=$totalCents AND $cashIn=0"
           " OR $instrument in CASHIERS_CHECK|MONEY_ORDER AND $funding=CASH AND $feeCents=@fees.instrumentCents AND $bondId=none AND $totalCents=$amountCents+$feeCents"
           " AND $accountId=none AND $cashIn=$totalCents AND $acctDebit=0 AND $totalCents<=@limits.drawerCents-@drawer.cashCents"
           " OR $instrument=BOND_SETTLEMENT AND $funding=BANK AND $feeCents=0 AND $totalCents=$amountCents AND $accountId=@acct.id AND acct.kind=BOND"
           " AND $bondId=@acct.id AND $customerId=@acct.holder AND $payeeId=$customerId AND $amountCents=@acct.availableCents AND $customerId in @bonds.owners"
           " AND $bondId in @bonds.register AND $bondId nin @bonds.redeemed AND $amountCents<=@limits.bondCents AND $acctDebit=0 AND $cashIn=0"] + HTAPP,
  "TL13": TOWN + [TNOSTOP] + DRAWER + ["$customerId in @cust.verified", "$customerId!=$actor"] + ACCT +
          ["acct.kind in LOAN|MORTGAGE|UTILITY", "$payKey nin @loan.keys", "$amountCents>=1", "$amountCents<=@acct.dueCents-@acct.paidCents",
           "$now>@acct.dueAt AND acct.lateFees=0 AND $feeCents=@fees.lateCents AND $feeInc=1 OR $now>@acct.dueAt AND acct.lateFees>=1 AND $feeCents=0 AND $feeInc=0"
           " OR $now<=@acct.dueAt AND $feeCents=0 AND $feeInc=0",
           "$cashCents=$amountCents+$feeCents", "$cashCents<=@limits.drawerCents-@drawer.cashCents"],
  "TL14": TOWN + [TNOSTOP, "$bagRef nin @special.refs"] + ACCT +
          ["$source nin TERM_DEPOSIT|RETIREMENT_PLAN OR acct.kind in TERM|RETIREMENT", "$source in TERM_DEPOSIT|RETIREMENT_PLAN OR acct.kind in CHECKING|SAVINGS",
           "$declaredCents>=1",
           "$countedCents=$declaredCents AND $result=MATCH AND $discInc=0 AND $discAcct=none"
           " OR $countedCents!=$declaredCents AND $result=DIFFERENCE AND $discInc=1 AND $discAcct=$accountId"] + HTCO("headId")
          + ["$headId!=@acct.holder"],  # r4 (A3-TL-AC02): the co-signer never counts a deposit into their own account
  "TL15": TOWN + [TNOSTOP] + DRAWER +
          ["$customerId in @cust.photo", "$customerId!=$actor", "$fxKey nin @fx.keys", "$currency=@fx.currency", "$foreignCents>=1", "$localCents>=1",
           "$feeCents=@fees.fxCents",
           f"$direction=BUY_FOREIGN AND $rateMicros=@fx.buyMicros AND $localCents=$payCents+$feeCents AND $payCents>=1 AND $payCents<=@drawer.cashCents AND $payCents={ZERO}-$drawerDelta"
           " OR $direction=SELL_FOREIGN AND $rateMicros=@fx.sellMicros AND $payCents=$localCents+$feeCents AND $drawerDelta=$payCents"
           " AND $payCents<=@limits.drawerCents-@drawer.cashCents", "$customerId!=none",
           # r4 (A3-TL-AC04-fx-payout-above-teller-limit): the local cash paid out on a purchase counts against the teller limit like any
           # payout: alone only up to the teller limit and only as the customer's first cash payout of the shift (pay.custs: splits),
           # otherwise exactly the amount a head teller approved for this customer's exchange (TL42), once
           "$direction=SELL_FOREIGN AND $useInc=0 AND $paidTo=none"
           " OR $direction=BUY_FOREIGN AND $paidTo=$customerId AND $payCents<=@limits.tellerCents AND $customerId nin @pay.custs AND $useInc=0"
           " OR $direction=BUY_FOREIGN AND $paidTo=$customerId AND $useInc=1 AND fxo.uses=0"
           " AND $payCents=@fxo.amountCents AND $customerId=@fxo.customer"] + fx_guard(),
  "TL16": TOWN + [TNOSTOP, "drawer.opened=true", "journal.lastAt! OR $now>@journal.lastAt",
                  "$debitsCents=$creditsCents AND $result=BALANCED AND $discInc=0 OR $debitsCents!=$creditsCents AND $result=OUT_OF_BALANCE AND $discInc=1"],
  "TL17": TOWN + [TNOSTOP, "disc.count>@disc.resolved", "$resRef nin @disc.refs"] + HTAPP,
  "TL18": TOWN + [TNOSTOP, "inq.lastAt! OR $now>@inq.lastAt",
                  "$customerId in @cust.verified", "$customerId=@acct.holder", "$accountId=@acct.id",
                  "$topic=ACCOUNT AND $discInc=0 AND $discAcct=none OR $topic=PROBLEM AND $discInc=1 AND $discAcct=$accountId"],
  "TL19": TOWN + [TNOSTOP, "$customerId in @cust.photo", "$customerId!=none", "$customerId!=$actor", "$accountId=@acct.id", "$customerId=@acct.holder", "$orderKey nin @services.keys",
                  "acct.kind in CHECKING|SAVINGS"],
  "TL20": TOWN + [TNOSTOP, "$customerId in @cust.verified", "$customerId!=$actor", "$customerId nin @offers.made",
                  "$product nin SAVINGS_PLAN|TERM_DEPOSIT OR $customerId=@acct.holder"],
  "TL21": TOWN + [TNOSTOP, "$customerId in @cust.photo", "$customerId!=$actor", "$customerId nin @coi.relatives", "$customerId nin @watch.blocked",
                  "$addressProof=true", "$appKey nin @accounts.keys", "$customerId!=none", "$approver!=$customerId"] + BMAPP,
  "TL22": TOWN + [TNOSTOP, "$letterRef nin @letters.refs", "$accountId=@acct.id", "$holderId=@acct.holder",
                  "$topic=DISCREPANCY AND $accountId in @disc.accounts OR $topic=UNPAID_ITEM AND acct.dueCents>@acct.paidCents AND $now>@acct.dueAt"],
  "TL23": TOWN + [TNOSTOP, "$items>=1", "$items<=@items.taken-@items.filed"],
  "TL24": TOWN + [TNOSTOP, "drawer.opened=true", "drawer.balanced=false", "check.pending=false", "$countedCents>=0",
                  "$countedCents=@drawer.cashCents AND $result=BALANCED AND $discInc=0 OR $countedCents>@drawer.cashCents AND $result=OVER AND $discInc=1"
                  " OR $countedCents<@drawer.cashCents AND $result=SHORT AND $discInc=1"] + HTCO("headId"),
  "TL25": TOWN + [TNOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR drawer.balanced=true", "$outcome!=CLOSED OR disc.resolved=@disc.count", "$outcome!=CLOSED OR items.filed=@items.taken",
                  "$outcome!=CLOSED OR order.pending=false", "$outcome!=CLOSED OR check.pending=false"],
  "TL26": ["$actor in @staff.headTellers"] + tl.ACT + [tl.NOT_REPORTED, TNOSTOP, "$actor!=@case.owner"] + ACCT +
          ["$customerId in @cust.photo", "$customerId!=none", "$customerId!=$actor",
           "$amountCents>@limits.tellerCents OR $customerId in @pay.custs", "$amountCents>=1",
           "$amountCents<=@limits.headTellerCents", "$amountCents<=@acct.availableCents-@acct.debitsCents", "$ref nin @override.refs",
           "acct.kind in CHECKING|SAVINGS"],
  # r4 (A3-TL-AC04-fx-payout-above-teller-limit): the exchange counterpart of TL26
  "TL42": ["$actor in @staff.headTellers"] + tl.ACT + [tl.NOT_REPORTED, TNOSTOP, "$actor!=@case.owner"] + DRAWER +
          ["$customerId in @cust.photo", "$customerId!=none", "$customerId!=$actor",
           "$amountCents>@limits.tellerCents OR $customerId in @pay.custs", "$amountCents>=1",
           "$amountCents<=@limits.headTellerCents", "$amountCents<=@drawer.cashCents", "$ref nin @fxo.refs"],
  "TL40": TOWN + [TNOSTOP, "check.pending=true", "$checkNo=@check.no"],
  "TL41": ["payee.lastAt! OR $now>@payee.lastAt", "$payeeId!=none", f"$name{NE}"]},
 "params": {"TL02": {"issueCents": "int 0..100000000000", "countedCents": "int 0..100000000000", "vaultDelta": "int -100000000000..0",
                     "result": "enum MATCH|DIFFERENCE", "discInc": "int 0..1", "headId": "id"},
            "TL03": {"countedCents": "int 0..1000000000000", "result": "enum MATCH|DIFFERENCE", "discInc": "int 0..1", "headId": "id"},
            "TL04": {"amountCents": "int 0..100000000000", "orderRef": "id"},
            "TL05": {"manifestRef": "id", "courierId": "id", "countedCents": "int 0..100000000000", "result": "enum MATCH|DIFFERENCE", "discInc": "int 0..1", "headId": "id"},
            "TL06": {"direction": "enum BUY|SELL", "amountCents": "int 0..100000000000", "drawerDelta": "int -100000000000..100000000000",
                     "vaultDelta": "int -100000000000..100000000000", "headId": "id"},
            "TL07": {"customerId": "id", "method": "enum PHOTO_ID|KNOWN_CUSTOMER|PHONE_CHALLENGE", "photoId": "id"},
            "TL08": {"checkNo": "id", "payeeId": "id", "amountCents": "int 0..100000000000", "wordsCents": "int 0..100000000000", "issuedAt": "int -100000000..100000000",
                     "draweeBank": "id", "draweeAccount": "id", "endorsed": "bool", "result": "enum ACCEPTED|REJECTED",
                     "reason": "enum NONE|NOT_ENDORSED|AMOUNTS_DIFFER|STALE|POSTDATED|UNKNOWN_BANK|ALTERED|PAYEE_NOT_IDENTIFIED|STOP_PAYMENT",
                     "okNo": "id", "rejNo": "id", "pending": "bool", "finalNo": "id",
                     "bankSlot": "enum " + "|".join(f"s{k}" for k in BANK_SLOTS) + "|x", **{f"f{k}": "id" for k in BANK_SLOTS}},
            "TL09": {"customerId": "id", "accountId": "id", "txnKey": "id", "cashCents": "int 0..100000000000", "checkCents": "int 0..100000000000",
                     "slipCents": "int 0..100000000000", "items": "int 1..2", "usedNo": "id", **{f"u{k}": "id" for k in BANK_SLOTS}},
            "TL10": {"source": "enum WITHDRAWAL|CHECK", "customerId": "id", "accountId": "id", "txnKey": "id", "amountCents": "int 0..100000000000",
                     "drawerDelta": "int -100000000000..0", "items": "int 1..2", "useInc": "int 0..1", "usedNo": "id", **{f"u{k}": "id" for k in BANK_SLOTS}},
            "TL11": {"accountId": "id", "holderId": "id", "kind": "enum CHECKING|SAVINGS|LOAN|MORTGAGE|UTILITY|TERM|RETIREMENT|BOND",
                     "availableCents": "int -1000000000000..1000000000000", "dueCents": "int -1000000000000..1000000000000", "dueAt": "int -100000000..100000000"},
            "TL12": {"instrument": "enum CASHIERS_CHECK|MONEY_ORDER|BOND_SETTLEMENT", "funding": "enum ACCOUNT|CASH|BANK", "customerId": "id", "accountId": "id",
                     "ccNo": "id", "payee": "text", "payeeId": "id", "amountCents": "int 0..100000000000", "feeCents": "int 0..100000000", "totalCents": "int 0..100000000000",
                     "acctDebit": "int 0..100000000000", "cashIn": "int 0..100000000000", "bondId": "id"},
            "TL13": {"customerId": "id", "accountId": "id", "payKey": "id", "amountCents": "int 0..100000000000", "feeCents": "int 0..100000000",
                     "feeInc": "int 0..1", "cashCents": "int 0..100000000000"},
            "TL14": {"source": "enum NIGHT_DEPOSIT|MAIL|ATM|ARMORED_CAR|TERM_DEPOSIT|RETIREMENT_PLAN", "bagRef": "id", "accountId": "id",
                     "declaredCents": "int 0..100000000000", "countedCents": "int 0..100000000000", "result": "enum MATCH|DIFFERENCE", "discInc": "int 0..1", "headId": "id",
                     "discAcct": "id"},
            "TL15": {"customerId": "id", "fxKey": "id", "direction": "enum BUY_FOREIGN|SELL_FOREIGN", "currency": "id", "rateMicros": "int 1..1000000000",
                     "foreignCents": "int 0..100000000000", "localCents": "int 0..100000000000", "feeCents": "int 0..100000000", "payCents": "int 0..100000000000",
                     "drawerDelta": "int -100000000000..100000000000", "useInc": "int 0..1", "paidTo": "id", **fx_params()},
            "TL16": {"debitsCents": "int 0..1000000000000", "creditsCents": "int 0..1000000000000", "result": "enum BALANCED|OUT_OF_BALANCE", "discInc": "int 0..1"},
            "TL17": {"resRef": "id", "resolution": "enum CORRECTING_ENTRY|REFERRED_TO_OPERATIONS|CUSTOMER_REFUNDED|EXPLAINED_NO_ERROR"},
            "TL18": {"channel": "enum COUNTER|PHONE", "topic": "enum ACCOUNT|PROBLEM", "customerId": "id", "accountId": "id", "discInc": "int 0..1", "discAcct": "id"},
            "TL19": {"customerId": "id", "accountId": "id", "item": "enum DEBIT_CARD|CHECKBOOK|STATEMENT_COPY", "orderKey": "id"},
            "TL20": {"customerId": "id", "product": "enum TRAVELERS_CHEQUES|SAVINGS_BOND|MONEY_ORDER|CASHIERS_CHECK|SAVINGS_PLAN|TERM_DEPOSIT"},
            "TL21": {"customerId": "id", "product": "enum CHECKING|SAVINGS|SAVINGS_PLAN|BOND_PURCHASE|TERM_DEPOSIT", "appKey": "id", "addressProof": "bool"},
            "TL22": {"letterRef": "id", "accountId": "id", "holderId": "id", "topic": "enum DISCREPANCY|UNPAID_ITEM"},
            "TL23": {"items": "int 0..100000", "medium": "enum FILE|IMAGE|MICROFILM"},
            "TL24": {"countedCents": "int 0..100000000000", "result": "enum BALANCED|OVER|SHORT", "discInc": "int 0..1", "headId": "id"},
            "TL25": {"outcome": "enum CLOSED|HELD", "reason": "enum NONE|DRAWER_NOT_BALANCED|DISCREPANCY_OPEN|ITEMS_UNFILED|ORDER_OUTSTANDING|STAFFING|EMERGENCY_AFTERMATH|OTHER"},
            "TL26": {"customerId": "id", "accountId": "id", "amountCents": "int 0..100000000000", "ref": "id"},
            "TL42": {"customerId": "id", "amountCents": "int 0..100000000000", "ref": "id"},
            "TL40": {"checkNo": "id", "reason": "enum FUNDS_SHORT|PRESENTER_DECLINED|PRESENTER_LEFT|NO_LARGE_PAYOUT_APPROVAL|OTHER"},
            "TL41": {"payeeId": "id", "name": "text"}},
 "bind": {"TL02": ["case.id"], "TL03": ["case.id", "vault.checks"], "TL05": ["case.id", "order.ref"], "TL06": ["case.id", "xfer.count"],
          "TL10": ["case.id", "acct.id", "txn.count"], "TL14": ["case.id", "special.count"], "TL20": ["case.id"], "TL21": ["case.id"], "TL24": ["case.id"],
          "TL26": ["case.id", "acct.id"], "TL42": ["case.id", "fx.count"], "TL15": ["case.id", "fx.count"], "TL12": ["case.id", "cc.count"]},
 "quals": {},
 "attestRoles": {"dual_count": HT, "courier_receipt": BVIS, "customer_signature": BVIS, "disclosure_ack": BVIS, "application_signature": BVIS, "regulations_ack": BVIS},
 "paramSigners": {"TL02": {"dual_count": "headId"}, "TL03": {"dual_count": "headId"}, "TL05": {"dual_count": "headId", "courier_receipt": "courierId"},
                  "TL06": {"dual_count": "headId"}, "TL10": {"customer_signature": "customerId"}, "TL12": {"customer_signature": "customerId"}, "TL14": {"dual_count": "headId"},
                  "TL20": {"disclosure_ack": "customerId"}, "TL15": {"regulations_ack": "customerId"}, "TL21": {"application_signature": "customerId"}, "TL24": {"dual_count": "headId"}},
 "approvers": {"TL04": [HT], "TL12": [HT], "TL17": [HT], "TL21": [BM]},
 "recipients": {"TL04": ["cash centre"], "TL18": ["customer"],
                "TL19": ["card and check vendor"], "TL22": "@acct.holder"},
 "repeatable": ["TL03", "TL04", "TL05", "TL06", "TL07", "TL08", "TL09", "TL10", "TL11", "TL12", "TL13", "TL14", "TL15", "TL16", "TL17", "TL18",
                "TL19", "TL20", "TL21", "TL22", "TL23", "TL26", "TL40", "TL41", "TL42"],
 "requiresMessage": ["TL04", "TL18", "TL19", "TL22"],
 "decides": {"TL08": (1, "result", {"ACCEPTED": "accepted", "REJECTED": "rejected"}),
             "TL24": (3, "result", {"BALANCED": "balanced", "OVER": "out of balance", "SHORT": "out of balance"}),
             "TL25": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"te1": (TE, []), "te2": (TE, []), "te3": (TE, []), "te9": (TE, []), "ht1": (HT, []), "ht2": (HT, []), "ht9": (HT, []),
            "bm1": (BM, []), "bm2": (BM, []), "cu1": (BVIS, []), "cu2": (BVIS, []), "cu3": (BVIS, []), "cu8": (BVIS, []), "cu9": (BVIS, []),
            "cr1": (BVIS, []), "cr9": (BVIS, [])},
 "dutyStates": {"G01": ["DRAWER_ISSUED", "VAULT_COUNTED", "CASH_ORDERED", "SHIPMENT_RECEIVED", "CASH_TRANSFERRED", "DRAWER_BALANCED", "DRAWER_OUT_OF_BALANCE"],
                "G02": ["CUSTOMER_IDENTIFIED", "CHECK_ACCEPTED", "CHECK_REJECTED", "CHECK_RELEASED", "DEPOSIT_RECEIPTED", "PAID_OUT", "OFFICIAL_CHECK_ISSUED",
                        "PAYMENT_POSTED", "SPECIAL_DEPOSIT_POSTED", "CURRENCY_EXCHANGED"],
                "G03": ["DISCREPANCY_OPEN", "DISCREPANCY_RESOLVED", "INQUIRY_ANSWERED", "SERVICE_ORDERED", "PRODUCT_DISCLOSED", "APPLICATION_APPROVED",
                        "LETTER_SENT", "LARGE_PAYOUT_APPROVED"],
                "G04": ["ITEMS_TAKEN", "ITEMS_SORTED", "ITEMS_FILED", "ITEMS_IMAGED"]},
 "dataObjects": [("Drawer and vault ledger", True, ["G01"], ["shiftId", "owner", "issuedCents", "drawerCents", "vaultCents", "countedCents", "result", "coSigner"]),
                 ("Customer transaction journal", True, ["G02"], ["txnKey", "customerId", "accountId", "kind", "amountCents", "feeCents", "receipt"]),
                 ("Check examination record", True, ["G02"], ["checkNo", "payeeId", "draweeBank", "issuedAt", "amountCents", "result", "reason"]),
                 ("Discrepancy and correspondence log", True, ["G03"], ["discrepancyNo", "source", "resolution", "approvedBy", "letterRef"]),
                 ("Filing log", True, ["G04"], ["itemsTaken", "itemsFiled", "medium"])],
 "measures": [("drawer balanced at first count", "shifts whose end-of-shift count equals the drawer balance / shifts closed", "higher"),
              ("discrepancies resolved", "discrepancies resolved / discrepancies opened (target 1)", "higher"),
              ("check exception rate", "checks rejected / checks examined", "lower"),
              ("items unfiled at close", "items taken and not filed at the shift close (target 0)", "lower"),
              ("vault count variance", "vault counts with a DIFFERENCE / vault counts", "lower")],
 "boundaries": ["Counting cash, opening bags and envelopes, moving cash between the drawer and the vault and balancing the drawer are physical acts done by the teller and co-signed by a head teller present (dual control); paying out is done by the teller against the customer's own signature; KEY only supplies the account record.",
                "Payouts above the teller limit, official checks, discrepancy resolutions and cash orders need a head teller's approval, and account applications the branch manager's; nobody approves their own work or transacts on their own or a relative's account.",
                "No cash moves and no customer is served while an emergency is active; an emergency call is open to every role in the branch."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Central Bank of Trinidad and Tobago's rules for licensed financial institutions (Financial "
                         "Institutions Act, 2008), the anti-money-laundering obligations for tellers (Proceeds of Crime Act and the Financial "
                         "Obligations Regulations: customer due diligence, large cash and suspicious transaction reporting to the FIU), the "
                         "Exchange Control rules on foreign currency and the Bills of Exchange Act on cheques (stale-dating, endorsement) are not "
                         "confirmed from primary text here (D8). The stale-check period, limits, fees, the daily rate sheet and the blocked list "
                         "are set-up inputs from their keepers until counsel confirms them.")}
TLX["defaults"] = {TE: "te1", HT: "ht2", BM: "bm1", BVIS: "cu1"}
TLX["software"] = ["Information Technology Incorporated Premier Teller", "Jack Henry & Associates Vertex", "Southern Data Systems TellerPro",
                   "Hyland Software OnBase", "Microsoft Excel", "Sage 50 Accounting"]
assemble(TLX, tl)
extra_emergency(TLX, tl, [("TL36", HT, ["2563"]), ("TL37", BM, ["2563"]), ("TL38", BVIS, ["2563"])],
                [("TL39", BM, "staff.managers", ["2563"])], down_rule())
TLX["guards"]["TL01"] = (["$actor in @staff.tellers"] + tl.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.headTellers", CANON1("case.id"),
                          CANON1("branch.id"), ids("staff.tellers"), ids("staff.headTellers"), ids("staff.managers"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), anylist("coi.relatives"), anylist("watch.blocked"),
                          CANON1("policy.ownBank")] + bank_setup_checks() + [ids("couriers.authorized"), anylist("bonds.owners"),
                          anylist("bonds.register"), CANON1("fx.currency")]
                         + real("fx.buyMicros", 1, FX_RATE_MAX) + real("fx.sellMicros", 1, FX_RATE_MAX) + ["fx.buyMicros<=@fx.sellMicros"]
                         + fx_table_checks()
                         + real("limits.tellerCents", 0, 100000000000) + real("limits.headTellerCents", 0, 100000000000)
                         + ["limits.tellerCents<=@limits.headTellerCents"] + real("limits.drawerCents", 0, 100000000000)
                         + real("limits.orderCents", 0, 100000000000) + real("limits.bondCents", 0, 100000000000)
                         + real("fees.instrumentCents", 0, 100000000) + real("fees.lateCents", 0, 100000000) + real("fees.fxCents", 0, 100000000)
                         + real("policy.staleMinutes", 1, 10000000) + real("vault.cashCents", 0, 1000000000000))
TLX["guards"]["TL01"] += tl.workflow_absent(TLX, "TL01", keep=("vault.cashCents",))
TLX["guards"] = {k: list(dict.fromkeys(v)) for k, v in TLX["guards"].items()}
add_run_counters(TLX)
add_clock(TLX, {"TL32", "TL36", "TL37", "TL38"})

# ---- TL scenarios ----
TI = {"case": {"id": "tl-2412", "status": "NEW"}, "branch": {"id": "br-07"},
      "staff": {"tellers": ["te1", "te2", "te3"], "headTellers": ["ht1", "ht2"], "managers": ["bm1", "bm2"], "absent": [], "suspended": []},
      "coi": {"declared": [], "relatives": ["cu9"]}, "watch": {"blocked": ["cu8"]},
      "banks": {"slots": dict(TI_SLOTS)}, "policy": {"ownBank": "bk-local", "staleMinutes": 259200},
      "couriers": {"authorized": ["cr1"]}, "bonds": {"owners": ["cu3"], "register": ["bd-501", "bd-502"]},
      "fx": {"currency": "usd", "buyMicros": 6700000, "sellMicros": 6850000},
      "limits": {"tellerCents": 500000, "headTellerCents": 2500000, "drawerCents": 3000000, "orderCents": 10000000, "bondCents": 1000000},
      "fees": {"instrumentCents": 1500, "lateCents": 2500, "fxCents": 1000},
      "vault": {"cashCents": 20000000}, "duty": {"clearer": "ht1"}}
TI["fx"]["bt"], TI["fx"]["st"] = fx_table(TI["fx"]["buyMicros"]), fx_table(TI["fx"]["sellMicros"])  # r2: the rate sheet's table of multiples
TOPEN = lambda by="te1": E("TL01", None, None, None, by)
TISSUE = lambda issue=1500000, counted=None, head="ht2", by="te1": E("TL02", {"issueCents": issue, "countedCents": issue if counted is None else counted, "vaultDelta": -issue, "result": "MATCH" if counted in (None, issue) else "DIFFERENCE", "discInc": 0 if counted in (None, issue) else 1, "headId": head}, ["dual_count"], None, by)
TVAULT = lambda counted=18500000, match=True, head="ht2", by="te1": E("TL03", {"countedCents": counted, "result": "MATCH" if match else "DIFFERENCE", "discInc": 0 if match else 1, "headId": head}, ["dual_count"], None, by)
TORDER = lambda amount=5000000, ref="co-77", to="cash centre", by="te1", apr="ht2": tuple(list(P._pad(E("TL04", {"amountCents": amount, "orderRef": ref}, None, (to, "cash order"), by))) + [{"approval": apr}])
TSHIP = lambda counted=5000000, ref="co-77", courier="cr1", head="ht2", by="te1": E("TL05", {"manifestRef": ref, "courierId": courier, "countedCents": counted, "result": "MATCH" if counted == 5000000 else "DIFFERENCE", "discInc": 0 if counted == 5000000 else 1, "headId": head}, ["dual_count", "courier_receipt"], None, by)
TXFER = lambda direction="BUY", amount=200000, head="ht2", by="te1": E("TL06", {"direction": direction, "amountCents": amount, "drawerDelta": amount if direction == "BUY" else -amount, "vaultDelta": -amount if direction == "BUY" else amount, "headId": head}, ["dual_count"], None, by)
TID = lambda cust="cu1", method="PHOTO_ID", by="te1": E("TL07", {"customerId": cust, "method": method, "photoId": cust if method != "PHONE_CHALLENGE" else "none"}, None, None, by)
TACCT = lambda acct="ac-1001", holder="cu1", kind="CHECKING", avail=800000, due=0, due_at=0: E("TL11", {"accountId": acct, "holderId": holder, "kind": kind, "availableCents": avail, "dueCents": due, "dueAt": due_at})
TCHK = lambda no="ck-4410", payee="cu1", amount=120000, bank="bk-north", acct="none", result="ACCEPTED", reason="NONE", issued=-1440, endorsed=True, words=None, by="te1": E("TL08", {"checkNo": no, "payeeId": payee, "amountCents": amount, "wordsCents": amount if words is None else words, "issuedAt": issued, "draweeBank": bank, "draweeAccount": acct, "endorsed": endorsed, "result": result, "reason": reason, "okNo": no if result == "ACCEPTED" else "none", "rejNo": "none" if result == "ACCEPTED" else no, "pending": result == "ACCEPTED",
                     "finalNo": no if reason not in ("NONE", "NOT_ENDORSED", "PAYEE_NOT_IDENTIFIED", "UNKNOWN_BANK") else "none", "bankSlot": slot_of(bank),
                     **f_parts(slot_of(bank), no if reason not in ("NONE", "NOT_ENDORSED", "PAYEE_NOT_IDENTIFIED", "UNKNOWN_BANK") else "none")}, None, None, by)
TDEP = lambda cash=50000, check=120000, key="tx-1", cust="cu1", acct="ac-1001", by="te1", used=None, uslot="s2": E("TL09", {"customerId": cust, "accountId": acct, "txnKey": key, "cashCents": cash, "checkCents": check, "slipCents": cash + check, "items": 2 if check else 1, "usedNo": used or ("ck-4410" if check else "none"), **u_parts(uslot if check else None, used or ("ck-4410" if check else "none"))}, None, None, by)
TPAY = lambda amount=60000, source="WITHDRAWAL", key="tx-2", cust="cu1", acct="ac-1001", use=0, by="te1", used=None, uslot="s1": E("TL10", {"source": source, "customerId": cust, "accountId": acct, "txnKey": key, "amountCents": amount, "drawerDelta": -amount, "items": 1, "useInc": use, "usedNo": used or ("ck-7781" if source == "CHECK" else "none"), **u_parts(uslot if source == "CHECK" else None, used or ("ck-7781" if source == "CHECK" else "none"))}, ["customer_signature"], None, by)
TOFF = lambda amount=900000, acct="ac-1001", ref="ovr-1", by="ht1", cust="cu1": E("TL26", {"customerId": cust, "accountId": acct, "amountCents": amount, "ref": ref}, ["override_approval"], None, by)
TFXOK = lambda amount=1004000, cust="cu3", ref="fxo-1", by="ht1": E("TL42", {"customerId": cust, "amountCents": amount, "ref": ref}, ["override_approval"], None, by)
TCC = lambda instrument="CASHIERS_CHECK", funding="ACCOUNT", amount=200000, cc="oc-9001", cust="cu1", acct="ac-1001", bond="none", by="te1", apr="ht2", payee_id=None, payee_name=None: tuple(list(P._pad(E("TL12", {"instrument": instrument, "funding": funding, "customerId": cust, "accountId": acct if funding == "ACCOUNT" else (bond if instrument == "BOND_SETTLEMENT" else "none"), "ccNo": cc, "payee": payee_name or ("Registered Owner Three" if instrument == "BOND_SETTLEMENT" else "Caribbean Motors Ltd"), "payeeId": payee_id or (cust if instrument == "BOND_SETTLEMENT" else "py-carib-motors"), "amountCents": amount, "feeCents": 0 if instrument == "BOND_SETTLEMENT" else 1500, "totalCents": amount + (0 if instrument == "BOND_SETTLEMENT" else 1500), "acctDebit": amount + 1500 if funding == "ACCOUNT" else 0, "cashIn": amount + 1500 if funding == "CASH" else 0, "bondId": bond}, ["customer_signature"], None, by))) + [{"approval": apr}])
TPAYEE = lambda pid="py-carib-motors", name="Caribbean Motors Ltd": E("TL41", {"payeeId": pid, "name": name})
TLOAN = lambda amount=150000, fee=0, key="ln-1", cust="cu3", acct="ln-2201", by="te1": E("TL13", {"customerId": cust, "accountId": acct, "payKey": key, "amountCents": amount, "feeCents": fee, "feeInc": 1 if fee else 0, "cashCents": amount + fee}, None, None, by)
TSPEC = lambda source="NIGHT_DEPOSIT", declared=350000, counted=None, bag="nd-31", acct="ac-1001", head="ht2", by="te1": E("TL14", {"source": source, "bagRef": bag, "accountId": acct, "declaredCents": declared, "countedCents": declared if counted is None else counted, "result": "MATCH" if counted in (None, declared) else "DIFFERENCE", "discInc": 0 if counted in (None, declared) else 1, "headId": head, "discAcct": "none" if counted in (None, declared) else acct}, ["dual_count"], None, by)
def TFX(direction="BUY_FOREIGN", local=None, cust="cu3", key="fx-1", by="te1", foreign=10000, use=0):
    rate = 6700000 if direction == "BUY_FOREIGN" else 6850000
    local = fx_local(rate, foreign) if local is None else local
    return E("TL15", dict({"customerId": cust, "fxKey": key, "direction": direction, "currency": "usd", "rateMicros": rate, "foreignCents": foreign,
                           "localCents": local, "feeCents": 1000, "payCents": local - 1000 if direction == "BUY_FOREIGN" else local + 1000,
                           "drawerDelta": -(local - 1000) if direction == "BUY_FOREIGN" else local + 1000,
                           "useInc": use, "paidTo": cust if direction == "BUY_FOREIGN" else "none"}, **fx_parts(rate, foreign, local)),
             ["regulations_ack"], None, by)
TJRN = lambda debits=290000, credits=290000, by="te1": E("TL16", {"debitsCents": debits, "creditsCents": credits, "result": "BALANCED" if debits == credits else "OUT_OF_BALANCE", "discInc": 0 if debits == credits else 1}, None, None, by)
TFIXD = lambda ref="ds-1", res="CORRECTING_ENTRY", by="te1", apr="ht2": tuple(list(P._pad(E("TL17", {"resRef": ref, "resolution": res}, None, None, by))) + [{"approval": apr}])
TINQ = lambda topic="ACCOUNT", cust="cu1", acct="ac-1001", channel="PHONE", to="customer", by="te1": E("TL18", {"channel": channel, "topic": topic, "customerId": cust, "accountId": acct, "discInc": 1 if topic == "PROBLEM" else 0, "discAcct": acct if topic == "PROBLEM" else "none"}, None, (to, "customer inquiry"), by)
TSERV = lambda item="DEBIT_CARD", key="sv-1", cust="cu1", acct="ac-1001", to="card and check vendor", by="te1": E("TL19", {"customerId": cust, "accountId": acct, "item": item, "orderKey": key}, None, (to, "card or check order"), by)
TPROD = lambda cust="cu1", product="SAVINGS_PLAN", by="te1": E("TL20", {"customerId": cust, "product": product}, ["disclosure_ack"], None, by)
TAPP = lambda cust="cu2", product="SAVINGS", key="ap-1", proof=True, by="te1", apr="bm1": tuple(list(P._pad(E("TL21", {"customerId": cust, "product": product, "appKey": key, "addressProof": proof}, ["application_signature"], None, by))) + [{"approval": apr}])
TLET = lambda topic="DISCREPANCY", ref="lt-1", acct="ac-1001", to="cu1", by="te1": E("TL22", {"letterRef": ref, "accountId": acct, "holderId": to, "topic": topic}, None, (to, "customer letter"), by)
TFILE = lambda items=3, by="te1": E("TL23", {"items": items, "medium": "IMAGE"}, None, None, by)
TBAL = lambda counted=1250000, result="BALANCED", head="ht2", by="te1": E("TL24", {"countedCents": counted, "result": result, "discInc": 0 if result == "BALANCED" else 1, "headId": head}, ["dual_count"], None, by)
TCLOSE = lambda outcome="CLOSED", reason="NONE", by="te1": E("TL25", {"outcome": outcome, "reason": reason}, None, None, by)
TEMG = lambda by="te1": E("TL32", None, None, ("emergency services", "hold-up at the counter"), by)
TCLR = lambda by="ht1": E("TL33", None, ["all_clear"], None, by)
TABS = lambda by="te2": E("TL34", None, None, (HT, "case owner absent"), by)
THAND = lambda to="te2", by="ht1": E("TL35", {"to": to}, None, None, by)
TCALL = lambda op="TL36", by="ht2": E(op, None, None, ("emergency services", "customer collapsed in the banking hall"), by)
TMCLR = lambda by="bm1": E("TL39", None, ["all_clear"], None, by)
TREL = lambda no="ck-8801", reason="FUNDS_SHORT", by="te1": E("TL40", {"checkNo": no, "reason": reason}, None, None, by)

T_FULL = "S1-drawer-issued-vault-counted-cash-ordered-received-deposit-withdrawal-official-check-services-balanced-filed-closed"
T_EXC = "S2-opening-difference-check-rejected-problem-logged-letter-journal-out-of-balance-drawer-short-resolved-held"
T_SVC = "S3-loan-paid-late-exchange-bond-settled-night-deposit-account-opened-large-on-us-check-cashed-cash-sold-balanced-closed"
T_EMERG = "S4-visitor-calls-before-open-manager-clears-duty-head-teller-absent-teller-manager-head-teller-call-head-teller-clears-held"
T_ABS = "S5-owner-reported-absent-handed-over-colleague-closes-held"

# drawer: 1,500,000 issued; +200,000 bought; deposit cash +50,000; withdrawal -60,000 => 1,690,000 at the count
_tl1 = timed([TOPEN(), TISSUE(), TVAULT(), TORDER(), TSHIP(), TXFER(), TID(), TACCT(), TCHK(), TDEP(), TPAY(), TPAYEE(), TCC(), TINQ(), TSERV(),
              TPROD(), TJRN(), TFILE(4), TBAL(1690000), TCLOSE()])
# drawer: 1,500,000 issued (counted 1,499,000: DIFFERENCE); count at the end 1,495,000 => SHORT
_tl2 = timed([TOPEN(), TISSUE(counted=1499000), TID("cu2"), TACCT("ac-2002", "cu2"), TCHK("ck-5520", "cu2", 90000, issued=-300000, result="REJECTED", reason="STALE"),
              TINQ("PROBLEM", "cu2", "ac-2002", "COUNTER"), TFIXD("ds-1"), TLET("DISCREPANCY", "lt-1", "ac-2002", "cu2"), TJRN(100000, 99000), TFIXD("ds-2", "REFERRED_TO_OPERATIONS"),
              TBAL(1495000, "SHORT"), TFIXD("ds-3", "REFERRED_TO_OPERATIONS"), TCLOSE("HELD", "OTHER")])
# drawer: 1,500,000; loan payment late 150,000 + 2,500 fee => 1,652,500; FX buy pays 66,000 => 1,586,500; on-us check 900,000 cashed
# => 686,500; sell 600,000 to vault => 86,500
_tl3 = timed([TOPEN(), TISSUE(), TID("cu3"), TACCT("ln-2201", "cu3", "LOAN", 0, 300000, 2), TLOAN(150000, 2500), TFX(), TACCT("bd-501", "cu3", "BOND", 250000), TPAYEE("cu3", "Registered Owner Three"),
              TCC("BOND_SETTLEMENT", "BANK", 250000, "oc-9002", "cu3", bond="bd-501"),
              TACCT("ac-1001", "cu1", avail=2000000), TSPEC(), TID("cu2"), TAPP(), TCHK("ck-7781", "cu2", 900000, "bk-local", "ac-1001"), TOFF(cust="cu2"),
              TPAY(900000, "CHECK", "tx-9", "cu2", use=1), TXFER("SELL", 600000), TFILE(5), TBAL(86500), TCLOSE()])
_tl4 = timed([TCALL("TL38", "cr1"), TOPEN(), TMCLR(), TISSUE(), TCALL("TL32", "te1"), TCALL("TL37", "bm2"), TCALL("TL36", "ht2"), TCLR("ht2"), TCLOSE("HELD", "EMERGENCY_AFTERMATH")])
_tl5 = timed([TOPEN(), TISSUE(), TABS(), THAND(), TCLOSE("HELD", "STAFFING", "te2")])
TLX["scenarios"] = [
 (T_FULL, None, None, TI, _tl1,
  [(1, {"drawer.cashCents": 1500000, "vault.cashCents": 18500000}), (3, {"order.pending": True}), (4, {"order.pending": False, "vault.cashCents": 23500000}),
   (5, {"drawer.cashCents": 1700000, "vault.cashCents": 23300000}), (8, {"check.pending": True}), (9, {"drawer.cashCents": 1750000, "check.pending": False}),
   (10, {"drawer.cashCents": 1690000, "acct.debitsCents": 60000}), (12, {"acct.debitsCents": 261500, "cc.issued": ["oc-9001"], "cc.payeeName": "Caribbean Motors Ltd"}),
   (18, {"drawer.balanced": True, "drawer.result": "BALANCED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "items.filed": 4, "disc.count": 0}),
  [("cash centre", "cash order"), ("customer", "customer inquiry"), ("card and check vendor", "card or check order")]),
 (T_EXC, None, None, TI, _tl2,
  [(1, {"disc.count": 1, "drawer.cashCents": 1500000}), (4, {"check.rejected": ["ck-5520"], "check.pending": False}), (5, {"disc.count": 2}),
   (6, {"disc.resolved": 1}), (8, {"disc.count": 3}), (10, {"disc.count": 4, "drawer.result": "SHORT"}), (11, {"disc.resolved": 3})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("cu2", "customer letter"), ("customer", "customer inquiry")]),
 (T_SVC, None, None, TI, _tl3,
  [(4, {"acct.paidCents": 150000, "drawer.cashCents": 1652500, "loan.feesCents": 2500}), (5, {"drawer.cashCents": 1586500}),
   (8, {"bonds.redeemed": ["bd-501"], "cc.payeeId": "cu3"}), (10, {"vault.cashCents": 18850000, "acct.creditsCents": 350000}), (12, {"accounts.opened": ["cu2"]}),
   (14, {"override.uses": 0}), (15, {"drawer.cashCents": 686500, "override.uses": 1}), (16, {"drawer.cashCents": 86500, "vault.cashCents": 19450000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
 (T_EMERG, None, None, init_of(TI, duty__clearer="ht1", staff__absent=["ht1"]), _tl4,
  [(0, {"emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "bm1"}), (5, {"emergency.calls": 3}),
   (6, {"emergency.calls": 4}), (7, {"emergency.active": False, "emergency.allClearBy": "ht2", "emergency.allClearNo": 4})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["cr1", "te1", "bm2", "ht2"]}),
  [("emergency services", "customer collapsed in the banking hall")]),
 (T_ABS, None, None, TI, _tl5, [(2, {"case.absentOwner": "te1"}), (3, {"case.owner": "te2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "te2"}), [(HT, "case owner absent")]),
]

# ---- TL fixtures (F-: replay bases only, not written) and liveness scenarios (R1-)
F_LARGE = "F-TL-large-withdrawal-approved-by-head-teller"
F_CALL = "F-TL-teller-calls-duty-head-teller-free"
R_ESC = "R1-TL-duty-head-teller-unreachable-manager-clears-15-minutes-after-call-held"
_f_large = timed([TOPEN(), TISSUE(2500000), TID("cu1"), TACCT(avail=3000000), TOFF(900000), TPAY(900000, use=1, key="tx-1")])
_f_call = timed([TOPEN(), TISSUE(), E("TL32", None, None, ("emergency services", "hold-up at the counter"), "te1", 10)])
_r_esc = timed(_f_call + [E("TL39", None, ["all_clear"], None, "bm1", 25), TXFER("SELL", 100000), TCLOSE("HELD", "EMERGENCY_AFTERMATH")])
TLX["scenarios"] += [
 (F_LARGE, None, None, TI, _f_large, [(4, {"override.uses": 0}), (5, {"override.uses": 1, "drawer.cashCents": 1600000})],
  {"override.uses": 1}, []),
 (F_CALL, None, None, TI, _f_call, [(2, {"emergency.active": True})], {"emergency.active": True}, [("emergency services", "hold-up at the counter")]),
 (R_ESC, None, None, TI, _r_esc, [(3, {"emergency.active": False, "emergency.allClearBy": "bm1"}), (4, {"drawer.cashCents": 1400000})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "hold-up at the counter")]),
]


def timed_neg(spec, nid, base, k, mut, cls=None, forbid=None):
    """neg() with event times: an inserted or replacing event that carries no time takes the time of the base event it stands
    at (every non-call step must carry its time, so an untimed step would be refused for that instead of on its guard)."""
    evs = scen(spec, base)[4]
    t = P._pad(evs[k])[5] if k < len(evs) else P._pad(evs[-1])[5] + 1
    mut = dict(mut)
    for key in ("event", "insert"):
        if key in mut and P._pad(mut[key])[5] is None:
            e = list(mut[key]) + [None] * (6 - len(mut[key]))
            e[5] = t
            mut[key] = tuple(e)
    if "insert" in mut and "event" in mut:
        # the kit's insert keeps the base event k; an inserted step followed by a different event needs its own replay base:
        # a fixture (F-, not written) of the base prefix plus the inserted step, with the event appended after it
        fx = "F-" + nid
        spec["scenarios"].append((fx, None, None, scen(spec, base)[3], list(evs[:k]) + [mut.pop("insert")], [], {}, []))
        base, k = fx, k + 1
    neg(spec, nid, base, k, mut, cls, forbid)


# ---- TL negatives ----
TLX["negatives"] = []
tn = lambda nid, base, k, mut, cls=None, forbid=None: timed_neg(TLX, nid, base, k, mut, cls, forbid)
tk = lambda sid, op, n=0: k_of(TLX, sid, op, n)
t1 = lambda op, n=0: tk(T_FULL, op, n)
t2 = lambda op, n=0: tk(T_EXC, op, n)
t3 = lambda op, n=0: tk(T_SVC, op, n)
t4 = lambda op, n=0: tk(T_EMERG, op, n)
t5 = lambda op, n=0: tk(T_ABS, op, n)
tL = lambda op, n=0: tk(F_LARGE, op, n)
CALLV = TCALL("TL38", "cu1")
for nid, init in [("teller-limit-above-head-teller-limit", {"limits.tellerCents": 3000000}), ("buy-rate-above-sell-rate", {"fx.buyMicros": 7000000}),
                  ("vault-negative", {"vault.cashCents": -1}), ("vault-as-text", {"vault.cashCents": "20000000"}), ("stale-period-zero", {"policy.staleMinutes": 0}),
                  ("late-fee-missing", {"fees.lateCents": DROP}), ("own-bank-not-a-known-bank", {"policy.ownBank": "bk-zz"}),
                  ("tellers-as-text", {"staff.tellers": "te1 te2"}), ("head-tellers-empty", {"staff.headTellers": []}), ("bank-slot-a-number", {"banks.slots.s2": 1}),
                  ("blocked-list-as-text", {"watch.blocked": "cu8"}), ("couriers-as-dict", {"couriers.authorized": {"cr1": True}}),
                  ("duty-clearer-not-a-head-teller", {"duty.clearer": "te2"}), ("case-id-blank", {"case.id": ""}), ("rate-currency-blank", {"fx.currency": ""}),
                  ("account-record-carried-in", {"acct.id": "ac-1001"}), ("opening-count-carried-in", {"opening.result": "MATCH"}),
                  ("balance-carried-in", {"drawer.result": "BALANCED"}), ("approval-carried-in", {"override.account": "ac-1001"}),
                  ("order-carried-in", {"order.amountCents": 5000000}), ("emergency-active-without-call", {"emergency.active": True})]:
    tn(f"N-TL-TL01-setup-{nid}", T_FULL, 0, {"init": init}, "GUARD")
tn("N-TL-TL01-opened-by-unrostered-teller", T_FULL, 0, {"by": "te9"}, "GUARD")
tn("N-TL-TL01-opened-by-absent-teller", T_FULL, 0, {"init": {"staff.absent": ["te1"]}}, "GUARD")
tn("N-TL-TL01-opened-by-head-teller", T_FULL, 0, {"by": "ht1"}, "ACTOR")
# TL02 opening issue
tn("N-TL-TL02-issue-over-vault", T_FULL, t1("TL02"), {"init": {"vault.cashCents": 1000000}}, "GUARD")
tn("N-TL-TL02-issue-over-drawer-limit", T_FULL, t1("TL02"), {"params": {"issueCents": 3500000, "countedCents": 3500000, "vaultDelta": -3500000}}, "GUARD")
tn("N-TL-TL02-vault-not-debited", T_FULL, t1("TL02"), {"params": {"vaultDelta": 0}}, "GUARD")
tn("N-TL-TL02-difference-recorded-as-match", T_FULL, t1("TL02"), {"params": {"countedCents": 1499000}}, "GUARD")
tn("N-TL-TL02-cosigner-teller-colleague", T_FULL, t1("TL02"), {"params": {"headId": "te2"}}, "GUARD")
tn("N-TL-TL02-cosigner-absent", T_FULL, t1("TL02"), {"init": {"staff.absent": ["ht2"]}}, "GUARD")
tn("N-TL-TL02-cosigner-suspended", T_FULL, t1("TL02"), {"init": {"staff.suspended": ["ht2"]}}, "GUARD")
tn("N-TL-TL02-cosigner-conflicted", T_FULL, t1("TL02"), {"init": {"coi.declared": ["ht2"]}}, "GUARD")
tn("N-TL-TL02-cosigner-unrostered", T_FULL, t1("TL02"), {"params": {"headId": "ht9"}}, "GUARD")
tn("N-TL-TL02-count-unsigned", T_FULL, t1("TL02"), {"att": {"dual_count": None}}, "ATTEST")
tn("N-TL-TL02-count-signed-by-another", T_FULL, t1("TL02"), {"att": {"dual_count": {"by": "ht1"}}}, "ATTEST")
tn("N-TL-TL02-issued-twice", T_FULL, t1("TL03"), {"event": TISSUE()}, "REPEAT")
tn("N-TL-TL02-issue-during-emergency", T_FULL, t1("TL02"), {"insert": CALLV}, "GUARD")
tn("N-TL-TL02-by-colleague-not-owner", T_FULL, t1("TL02"), {"by": "te2"}, "GUARD")
# TL03 vault audit
tn("N-TL-TL03-vault-difference-recorded-as-match", T_FULL, t1("TL03"), {"params": {"countedCents": 18400000}}, "GUARD")
tn("N-TL-TL03-vault-match-flagged-difference", T_FULL, t1("TL03"), {"params": {"result": "DIFFERENCE", "discInc": 0}}, "GUARD")
tn("N-TL-TL03-vault-cosigned-by-teller", T_FULL, t1("TL03"), {"params": {"headId": "te2"}}, "GUARD")
tn("N-TL-TL03-vault-count-unsigned", T_FULL, t1("TL03"), {"att": {"dual_count": None}}, "ATTEST")
tn("N-TL-TL03-vault-count-during-emergency", T_FULL, t1("TL03"), {"insert": CALLV}, "GUARD")
tn("N-TL-TL03-vault-recount-same-minute", T_FULL, t1("TL04"), {"event": TVAULT(18500000)[:5] + (P._pad(scen(TLX, T_FULL)[4][t1("TL03")])[5],)}, "GUARD")
# TL04 cash order
tn("N-TL-TL04-order-without-approval", T_FULL, t1("TL04"), {"approval": None}, "GUARD")
tn("N-TL-TL04-order-approved-by-teller-colleague", T_FULL, t1("TL04"), {"approval": {"by": "te2"}}, "GUARD")
tn("N-TL-TL04-order-approver-absent", T_FULL, t1("TL04"), {"approval": {"by": "ht1"}, "init": {"staff.absent": ["ht1"]}}, "GUARD")
tn("N-TL-TL04-order-approver-conflicted", T_FULL, t1("TL04"), {"approval": {"by": "ht1"}, "init": {"coi.declared": ["ht1"]}}, "GUARD")
tn("N-TL-TL04-order-over-limit", T_FULL, t1("TL04"), {"params": {"amountCents": 20000000}}, "GUARD")
tn("N-TL-TL04-second-order-while-outstanding", T_FULL, t1("TL05"), {"event": TORDER(ref="co-78")}, "GUARD")
tn("N-TL-TL04-order-reference-reused", T_FULL, t1("TL06"), {"event": TORDER()}, "GUARD")
tn("N-TL-TL04-order-to-another-recipient", T_FULL, t1("TL04"), {"event": TORDER(to="customer")}, "COMM")
# TL05 shipment
tn("N-TL-TL05-unauthorised-courier", T_FULL, t1("TL05"), {"params": {"courierId": "cr9"}}, "GUARD")
tn("N-TL-TL05-short-shipment-recorded-as-match", T_FULL, t1("TL05"), {"params": {"countedCents": 4900000}}, "GUARD")
tn("N-TL-TL05-wrong-manifest", T_FULL, t1("TL05"), {"params": {"manifestRef": "co-99"}}, "GUARD")
tn("N-TL-TL05-shipment-without-order", T_EXC, t2("TL07"), {"event": TSHIP()}, "GUARD")
tn("N-TL-TL05-courier-receipt-unsigned", T_FULL, t1("TL05"), {"att": {"courier_receipt": None}}, "ATTEST")
tn("N-TL-TL05-courier-receipt-signed-by-another", T_FULL, t1("TL05"), {"att": {"courier_receipt": {"by": "cu2"}, "dual_count": {"by": "ht2"}}}, "ATTEST")
tn("N-TL-TL05-shipment-cosigner-teller", T_FULL, t1("TL05"), {"params": {"headId": "te2"}}, "GUARD")
# TL06 transfer
tn("N-TL-TL06-buy-over-drawer-limit", T_FULL, t1("TL06"), {"params": {"amountCents": 2000000, "drawerDelta": 2000000, "vaultDelta": -2000000}}, "GUARD")
tn("N-TL-TL06-buy-without-vault-debit", T_FULL, t1("TL06"), {"params": {"vaultDelta": 0}}, "GUARD")
tn("N-TL-TL06-sell-more-than-drawer", T_SVC, t3("TL06"), {"params": {"amountCents": 700000, "drawerDelta": -700000, "vaultDelta": 700000}}, "GUARD")
tn("N-TL-TL06-sell-credited-wrong", T_SVC, t3("TL06"), {"params": {"vaultDelta": 1000000}}, "GUARD")
tn("N-TL-TL06-transfer-cosigner-teller", T_FULL, t1("TL06"), {"params": {"headId": "te3"}}, "GUARD")
tn("N-TL-TL06-transfer-unsigned", T_FULL, t1("TL06"), {"att": {"dual_count": None}}, "ATTEST")
tn("N-TL-TL06-transfer-during-emergency", T_FULL, t1("TL06"), {"insert": CALLV}, "GUARD")
tn("N-TL-TL06-buy-after-balance", T_FULL, t1("TL25"), {"event": TXFER()}, "GUARD")
# TL07 identification
tn("N-TL-TL07-teller-identifies-self", T_FULL, t1("TL07"), {"params": {"customerId": "te1", "photoId": "te1"}}, "GUARD")
tn("N-TL-TL07-identify-relative", T_FULL, t1("TL07"), {"params": {"customerId": "cu9", "photoId": "cu9"}}, "GUARD")
tn("N-TL-TL07-identify-blocked-person", T_FULL, t1("TL07"), {"params": {"customerId": "cu8", "photoId": "cu8"}}, "GUARD")
tn("N-TL-TL07-phone-check-recorded-as-photo", T_FULL, t1("TL07"), {"params": {"method": "PHONE_CHALLENGE"}}, "GUARD")
tn("N-TL-TL07-identified-twice", T_FULL, t1("TL11"), {"event": TID()}, "GUARD")
tn("N-TL-TL07-identify-during-emergency", T_FULL, t1("TL07"), {"insert": CALLV}, "GUARD")
tn("N-TL-TL07-identify-by-reported-owner", T_ABS, t5("TL35"), {"event": TID("cu1", "PHOTO_ID", "te1")}, "GUARD")
# TL08 check examination
tn("N-TL-TL08-accept-stale-check", T_FULL, t1("TL08"), {"params": {"issuedAt": -300000}}, "GUARD")
tn("N-TL-TL08-accept-postdated-check", T_FULL, t1("TL08"), {"params": {"issuedAt": 100000}}, "GUARD")
tn("N-TL-TL08-accept-unendorsed", T_FULL, t1("TL08"), {"params": {"endorsed": False}}, "GUARD")
tn("N-TL-TL08-accept-amounts-differ", T_FULL, t1("TL08"), {"params": {"wordsCents": 12000}}, "GUARD")
tn("N-TL-TL08-accept-unknown-bank", T_FULL, t1("TL08"), {"params": {"draweeBank": "bk-zz"}}, "GUARD")
tn("N-TL-TL08-accept-payee-not-identified", T_FULL, t1("TL08"), {"params": {"payeeId": "cu2"}}, "GUARD")
tn("N-TL-TL08-accepted-not-marked-waiting", T_FULL, t1("TL08"), {"params": {"pending": False}}, "GUARD")
tn("N-TL-TL08-reject-without-reason", T_EXC, t2("TL08"), {"params": {"reason": "NONE"}}, "GUARD")
tn("N-TL-TL08-second-check-while-one-waits", T_FULL, t1("TL09"), {"event": TCHK(no="ck-4411")}, "GUARD")
tn("N-TL-TL08-check-examined-twice", T_FULL, t1("TL10"), {"event": TCHK()}, "GUARD")
tn("N-TL-TL08-on-us-check-without-account", T_SVC, t3("TL08"), {"params": {"draweeAccount": "none"}}, "GUARD")
tn("N-TL-TL08-other-bank-check-naming-an-account", T_FULL, t1("TL08"), {"params": {"draweeAccount": "ac-1001"}}, "GUARD")
tn("N-TL-TL08-examine-during-emergency", T_FULL, t1("TL08"), {"insert": CALLV}, "GUARD")
# TL09 deposit
tn("N-TL-TL09-slip-total-wrong", T_FULL, t1("TL09"), {"params": {"slipCents": 160000}}, "GUARD")
tn("N-TL-TL09-check-amount-differs", T_FULL, t1("TL09"), {"params": {"checkCents": 100000, "slipCents": 150000}}, "GUARD")
tn("N-TL-TL09-over-drawer-limit", T_FULL, t1("TL09"), {"params": {"cashCents": 2000000, "slipCents": 2120000}}, "GUARD")
tn("N-TL-TL09-to-other-account", T_FULL, t1("TL09"), {"params": {"accountId": "ac-9999"}}, "GUARD")
tn("N-TL-TL09-transaction-key-reused", T_FULL, t1("TL10"), {"event": TDEP(check=0, key="tx-1")}, "GUARD")
tn("N-TL-TL09-teller-own-account", T_FULL, t1("TL09"), {"before": {t1("TL11"): {"params": {"holderId": "te1"}}}}, "GUARD")
tn("N-TL-TL09-relative-account", T_FULL, t1("TL09"), {"before": {t1("TL11"): {"params": {"holderId": "cu9"}}}}, "GUARD")
tn("N-TL-TL09-check-left-out-of-deposit", T_FULL, t1("TL09"), {"params": {"checkCents": 0, "slipCents": 50000, "items": 1}}, "GUARD")
tn("N-TL-TL09-loan-account-deposit", T_FULL, t1("TL09"), {"before": {t1("TL11"): {"params": {"kind": "LOAN"}}}}, "GUARD")
tn("N-TL-TL09-deposit-during-emergency", T_FULL, t1("TL09"), {"insert": CALLV}, "GUARD")
# TL10 payout
tn("N-TL-TL10-over-available-balance", T_FULL, t1("TL10"), {"before": {t1("TL11"): {"params": {"availableCents": 50000}}}}, "GUARD")
tn("N-TL-TL10-over-teller-limit-without-approval", T_FULL, t1("TL10"), {"params": {"amountCents": 600000, "drawerDelta": -600000}}, "GUARD")
tn("N-TL-TL10-withdrawal-by-non-holder", T_SVC, t3("TL10"), {"params": {"source": "WITHDRAWAL"}}, "GUARD")
tn("N-TL-TL10-signature-missing", T_FULL, t1("TL10"), {"att": {"customer_signature": None}}, "ATTEST")
tn("N-TL-TL10-signature-signed-by-another", T_FULL, t1("TL10"), {"att": {"customer_signature": {"by": "cu2"}}}, "ATTEST")
tn("N-TL-TL10-drawer-not-debited", T_FULL, t1("TL10"), {"params": {"drawerDelta": -1}}, "GUARD")
tn("N-TL-TL10-over-drawer", T_FULL, t1("TL10"), {"before": {t1("TL11"): {"params": {"availableCents": 9000000}}},
                                                  "params": {"amountCents": 1800000, "drawerDelta": -1800000}}, "GUARD")
tn("N-TL-TL10-teller-own-account", T_FULL, t1("TL10"), {"insert": TACCT("ac-5005", "te1"), "params": {"accountId": "ac-5005"}}, "GUARD")
tn("N-TL-TL10-check-cashed-for-another-amount", T_SVC, t3("TL10"), {"params": {"amountCents": 800000, "drawerDelta": -800000}}, "GUARD")
tn("N-TL-TL10-check-drawn-on-another-account", T_SVC, t3("TL10"), {"insert": TACCT("ac-6006", "cu1", avail=2000000), "params": {"accountId": "ac-6006"}}, "GUARD")
tn("N-TL-TL10-payout-during-emergency", T_FULL, t1("TL10"), {"insert": CALLV}, "GUARD")
tn("N-TL-TL10-payout-after-balance", T_FULL, t1("TL25"), {"event": TPAY(10000, key="tx-5")}, "GUARD")
tn("N-TL-TL10-large-without-approval", F_LARGE, tL("TL26"), {"event": TPAY(900000, use=1, key="tx-1")}, "GUARD")
tn("N-TL-TL10-large-flagged-small", F_LARGE, tL("TL10"), {"params": {"useInc": 0}}, "GUARD")
tn("N-TL-TL10-approval-reused", F_LARGE, len(_f_large), {"event": TPAY(900000, use=1, key="tx-2")}, "GUARD")
tn("N-TL-TL10-approval-for-another-amount", F_LARGE, tL("TL10"), {"params": {"amountCents": 800000, "drawerDelta": -800000}}, "GUARD")
tn("N-TL-TL10-approval-for-another-account", F_LARGE, tL("TL10"), {"insert": TACCT("ac-3003", "cu1", avail=3000000), "params": {"accountId": "ac-3003"}}, "GUARD")
# TL11 core banking feed
tn("N-TL-TL11-negative-balance", T_FULL, t1("TL11"), {"params": {"availableCents": -1}}, "GUARD")
tn("N-TL-TL11-negative-amount-due", T_SVC, t3("TL11"), {"params": {"dueCents": -5}}, "GUARD")
tn("N-TL-TL11-record-same-minute", T_SVC, t3("TL11", 1), {"insert": TACCT("ac-7007", "cu1")}, "GUARD")
# TL12 official checks
tn("N-TL-TL12-without-approval", T_FULL, t1("TL12"), {"approval": None}, "GUARD")
tn("N-TL-TL12-approved-by-teller-colleague", T_FULL, t1("TL12"), {"approval": {"by": "te2"}}, "GUARD")
tn("N-TL-TL12-approver-absent", T_FULL, t1("TL12"), {"approval": {"by": "ht1"}, "init": {"staff.absent": ["ht1"]}}, "GUARD")
tn("N-TL-TL12-fee-waived", T_FULL, t1("TL12"), {"params": {"feeCents": 0, "totalCents": 200000, "acctDebit": 200000}}, "GUARD")
tn("N-TL-TL12-over-available", T_FULL, t1("TL12"), {"params": {"amountCents": 900000, "totalCents": 901500, "acctDebit": 901500}}, "GUARD")
tn("N-TL-TL12-account-not-debited", T_FULL, t1("TL12"), {"params": {"acctDebit": 0}}, "GUARD")
tn("N-TL-TL12-instrument-number-reused", T_FULL, t1("TL18"), {"event": TCC()}, "GUARD")
tn("N-TL-TL12-cash-funded-without-cash", T_FULL, t1("TL12"), {"params": {"funding": "CASH", "accountId": "none", "acctDebit": 0, "cashIn": 0}}, "GUARD")
tn("N-TL-TL12-bond-to-non-owner", T_SVC, t3("TL12"), {"init": {"bonds.owners": ["cu2"]}}, "GUARD")
tn("N-TL-TL12-bond-redeemed-twice", T_SVC, t3("TL11", 2), {"event": TCC("BOND_SETTLEMENT", "BANK", 250000, "oc-9003", "cu3", bond="bd-501")}, "GUARD")
tn("N-TL-TL12-bond-not-registered", T_SVC, t3("TL12"), {"params": {"bondId": "bd-999"}}, "GUARD")
tn("N-TL-TL12-bond-over-limit", T_SVC, t3("TL12"), {"params": {"amountCents": 1200000, "totalCents": 1200000}}, "GUARD")
tn("N-TL-TL12-official-check-during-emergency", T_FULL, t1("TL12"), {"insert": CALLV}, "GUARD")
# TL13 loan and bill payments
tn("N-TL-TL13-payment-over-amount-due", T_SVC, t3("TL13"), {"params": {"amountCents": 400000, "cashCents": 402500}}, "GUARD")
tn("N-TL-TL13-late-fee-skipped", T_SVC, t3("TL13"), {"params": {"feeCents": 0, "feeInc": 0, "cashCents": 150000}}, "GUARD")
tn("N-TL-TL13-late-fee-charged-twice", T_SVC, t3("TL15"), {"event": TLOAN(1000, 2500, "ln-2")}, "GUARD")
tn("N-TL-TL13-fee-before-due", T_SVC, t3("TL13"), {"before": {t3("TL11"): {"params": {"dueAt": 100000}}}}, "GUARD")
tn("N-TL-TL13-payment-key-reused", T_SVC, t3("TL15"), {"event": TLOAN(1000, 0, "ln-1")}, "GUARD")
tn("N-TL-TL13-payment-to-current-account", T_FULL, t1("TL12"), {"event": TLOAN(10000, 0, "ln-9", "cu1", "ac-1001")}, "GUARD")
tn("N-TL-TL13-cash-not-payment-plus-fee", T_SVC, t3("TL13"), {"params": {"cashCents": 150000}}, "GUARD")
# TL14 special deposits
tn("N-TL-TL14-difference-recorded-as-match", T_SVC, t3("TL14"), {"params": {"countedCents": 340000}}, "GUARD")
tn("N-TL-TL14-term-deposit-to-current-account", T_SVC, t3("TL14"), {"params": {"source": "TERM_DEPOSIT"}}, "GUARD")
tn("N-TL-TL14-bag-reused", T_SVC, t3("TL07", 1), {"event": TSPEC()}, "GUARD")
tn("N-TL-TL14-unsigned", T_SVC, t3("TL14"), {"att": {"dual_count": None}}, "ATTEST")
tn("N-TL-TL14-cosigned-by-teller", T_SVC, t3("TL14"), {"params": {"headId": "te2"}}, "GUARD")
tn("N-TL-TL14-teller-own-account", T_SVC, t3("TL14"), {"before": {t3("TL11", 2): {"params": {"holderId": "te1"}}}}, "GUARD")
# TL15 foreign exchange
tn("N-TL-TL15-sell-rate-on-a-buy", T_SVC, t3("TL15"), {"params": {"rateMicros": 6850000}}, "GUARD")
tn("N-TL-TL15-fee-waived", T_SVC, t3("TL15"), {"params": {"feeCents": 0, "payCents": 67000, "drawerDelta": -67000}}, "GUARD")
tn("N-TL-TL15-other-currency", T_SVC, t3("TL15"), {"params": {"currency": "eur"}}, "GUARD")
tn("N-TL-TL15-drawer-not-debited", T_SVC, t3("TL15"), {"params": {"drawerDelta": 0}}, "GUARD")
tn("N-TL-TL15-customer-not-identified", T_SVC, t3("TL15"), {"params": {"customerId": "cu2"}}, "GUARD")
tn("N-TL-TL15-regulations-unacknowledged", T_SVC, t3("TL15"), {"att": {"regulations_ack": None}}, "ATTEST")
tn("N-TL-TL15-regulations-signed-by-another", T_SVC, t3("TL15"), {"att": {"regulations_ack": {"by": "cu2"}}}, "ATTEST")
tn("N-TL-TL15-exchange-key-reused", T_SVC, t3("TL12"), {"event": TFX()}, "GUARD")
# TL16 journal
tn("N-TL-TL16-out-of-balance-recorded-balanced", T_FULL, t1("TL16"), {"params": {"creditsCents": 280000}}, "GUARD")
tn("N-TL-TL16-mistake-not-opened", T_EXC, t2("TL16"), {"params": {"discInc": 0}}, "GUARD")
tn("N-TL-TL16-journal-during-emergency", T_FULL, t1("TL16"), {"insert": CALLV}, "GUARD")
# TL17 discrepancy resolution
tn("N-TL-TL17-without-approval", T_EXC, t2("TL17"), {"approval": None}, "GUARD")
tn("N-TL-TL17-approved-by-teller-colleague", T_EXC, t2("TL17"), {"approval": {"by": "te2"}}, "GUARD")
tn("N-TL-TL17-approver-suspended", T_EXC, t2("TL17"), {"approval": {"by": "ht1"}, "init": {"staff.suspended": ["ht1"]}}, "GUARD")
tn("N-TL-TL17-nothing-to-resolve", T_FULL, t1("TL18"), {"event": TFIXD()}, "GUARD")
tn("N-TL-TL17-reference-reused", T_EXC, t2("TL17", 1), {"event": TFIXD("ds-1")}, "GUARD")
# TL18 inquiries
tn("N-TL-TL18-account-question-for-non-holder", T_FULL, t1("TL18"), {"insert": TID("cu2"), "params": {"customerId": "cu2"}}, "GUARD")
tn("N-TL-TL18-unidentified-caller", T_EXC, t2("TL18"), {"insert": TACCT("ac-3003", "cu3"), "params": {"customerId": "cu3", "accountId": "ac-3003"}}, "GUARD")
tn("N-TL-TL18-problem-not-logged", T_EXC, t2("TL18"), {"params": {"discInc": 0}}, "GUARD")
tn("N-TL-TL18-silent-answer", T_FULL, t1("TL18"), {"event": E("TL18", {"channel": "PHONE", "topic": "ACCOUNT", "customerId": "cu1", "accountId": "ac-1001", "discInc": 0, "discAcct": "none"}, None, None, "te1")}, "COMM")
# TL19 special services
tn("N-TL-TL19-service-for-non-holder", T_FULL, t1("TL19"), {"insert": TID("cu2"), "params": {"customerId": "cu2"}}, "GUARD")
tn("N-TL-TL19-order-key-reused", T_FULL, t1("TL20"), {"event": TSERV(item="CHECKBOOK")}, "GUARD")
tn("N-TL-TL19-phone-identified-only", T_EXC, t2("TL08"), {"before": {t2("TL07"): {"params": {"method": "PHONE_CHALLENGE", "photoId": "none"}}}, "event": TSERV(cust="cu2", acct="ac-2002")}, "GUARD")
tn("N-TL-TL19-silent-order", T_FULL, t1("TL19"), {"event": E("TL19", {"customerId": "cu1", "accountId": "ac-1001", "item": "DEBIT_CARD", "orderKey": "sv-1"}, None, None, "te1")}, "COMM")
# TL20 product disclosure
tn("N-TL-TL20-savings-plan-to-non-holder", T_SVC, t3("TL21"), {"event": TPROD("cu2", "TERM_DEPOSIT")}, "GUARD")
tn("N-TL-TL20-offered-twice", T_FULL, t1("TL16"), {"event": TPROD(product="SAVINGS_BOND")}, "GUARD")
tn("N-TL-TL20-disclosure-unsigned", T_FULL, t1("TL20"), {"att": {"disclosure_ack": None}}, "ATTEST")
tn("N-TL-TL20-disclosure-signed-by-another", T_FULL, t1("TL20"), {"att": {"disclosure_ack": {"by": "cu2"}}}, "ATTEST")
# TL21 account applications
tn("N-TL-TL21-without-manager-approval", T_SVC, t3("TL21"), {"approval": None}, "GUARD")
tn("N-TL-TL21-approved-by-head-teller", T_SVC, t3("TL21"), {"approval": {"by": "ht2"}}, "GUARD")
tn("N-TL-TL21-manager-absent", T_SVC, t3("TL21"), {"init": {"staff.absent": ["bm1"]}}, "GUARD")
tn("N-TL-TL21-no-address-proof", T_SVC, t3("TL21"), {"params": {"addressProof": False}}, "GUARD")
tn("N-TL-TL21-application-key-reused", T_SVC, t3("TL08"), {"event": TAPP(product="SAVINGS_PLAN")}, "GUARD")
tn("N-TL-TL21-application-unsigned", T_SVC, t3("TL21"), {"att": {"application_signature": None}}, "ATTEST")
tn("N-TL-TL21-application-signed-by-another", T_SVC, t3("TL21"), {"att": {"application_signature": {"by": "cu3"}}}, "ATTEST")
tn("N-TL-TL21-unidentified-applicant", T_SVC, t3("TL21"), {"params": {"customerId": "cu1"}}, "GUARD")
# TL22 letters
tn("N-TL-TL22-discrepancy-letter-without-discrepancy", T_FULL, t1("TL18"), {"event": TLET()}, "GUARD")
tn("N-TL-TL22-letter-to-another-person", T_EXC, t2("TL22"), {"event": TLET("DISCREPANCY", "lt-1", "ac-2002", "cu3")}, "GUARD")
tn("N-TL-TL22-unpaid-letter-before-due", T_SVC, t3("TL13"), {"event": TLET("UNPAID_ITEM", "lt-2", "ln-2201", "cu3"),
                                                              "before": {t3("TL11"): {"params": {"dueAt": 100000}}}}, "GUARD")
tn("N-TL-TL22-letter-reference-reused", T_EXC, t2("TL16"), {"event": TLET("DISCREPANCY", "lt-1", "ac-2002", "cu2")}, "GUARD")
tn("N-TL-TL22-silent-letter", T_EXC, t2("TL22"), {"event": E("TL22", {"letterRef": "lt-1", "accountId": "ac-2002", "holderId": "cu2", "topic": "DISCREPANCY"}, None, None, "te1")}, "COMM")
# TL23 filing
tn("N-TL-TL23-file-more-than-taken", T_FULL, t1("TL23"), {"params": {"items": 9}}, "GUARD")
tn("N-TL-TL23-file-during-emergency", T_FULL, t1("TL23"), {"insert": CALLV}, "GUARD")
# TL24 balancing
tn("N-TL-TL24-short-recorded-as-balanced", T_FULL, t1("TL24"), {"params": {"countedCents": 1680000}}, "GUARD")
tn("N-TL-TL24-over-recorded-as-short", T_FULL, t1("TL24"), {"params": {"countedCents": 1700000, "result": "SHORT", "discInc": 1}}, "GUARD")
tn("N-TL-TL24-balanced-twice", T_FULL, t1("TL25"), {"event": TBAL(1690000)}, "REPEAT")
tn("N-TL-TL24-balance-while-check-waits", T_FULL, t1("TL09"), {"event": TBAL(1700000)}, "GUARD")
tn("N-TL-TL24-unsigned", T_FULL, t1("TL24"), {"att": {"dual_count": None}}, "ATTEST")
tn("N-TL-TL24-signed-by-another", T_FULL, t1("TL24"), {"att": {"dual_count": {"by": "ht1"}}}, "ATTEST")
tn("N-TL-TL24-cosigner-unrostered", T_FULL, t1("TL24"), {"params": {"headId": "ht9"}}, "GUARD")
tn("N-TL-TL24-balance-during-emergency", T_FULL, t1("TL24"), {"insert": CALLV}, "GUARD")
# TL25 close
tn("N-TL-TL25-close-with-discrepancy-open", T_EXC, t2("TL17", 2), {"event": TCLOSE()}, "GUARD")
tn("N-TL-TL25-close-unbalanced", T_FULL, t1("TL16"), {"event": TCLOSE()}, "GUARD")
tn("N-TL-TL25-close-items-unfiled", T_FULL, t1("TL25"), {"before": {t1("TL23"): {"params": {"items": 2}}}}, "GUARD")
tn("N-TL-TL25-held-without-reason", T_FULL, t1("TL25"), {"params": {"outcome": "HELD"}}, "GUARD")
tn("N-TL-TL25-close-during-emergency", F_CALL, 3, {"event": TCLOSE("HELD", "EMERGENCY_AFTERMATH")}, "GUARD")
tn("N-TL-TL25-close-by-colleague", T_FULL, t1("TL25"), {"by": "te2"}, "GUARD")
tn("N-TL-TL25-close-by-reported-owner", T_ABS, t5("TL35"), {"event": TCLOSE("HELD", "STAFFING", "te1")}, "GUARD")
tn("N-TL-TL25-close-with-order-outstanding", T_FULL, t1("TL05"), {"event": TCLOSE("CLOSED")}, "GUARD")
# TL26 large payout approval
tn("N-TL-TL26-approved-by-teller", F_LARGE, tL("TL26"), {"by": "te2"}, "ACTOR")
tn("N-TL-TL26-approver-absent", F_LARGE, tL("TL26"), {"init": {"staff.absent": ["ht1"]}}, "GUARD")
tn("N-TL-TL26-approver-unrostered", F_LARGE, tL("TL26"), {"by": "ht9"}, "GUARD")
tn("N-TL-TL26-over-head-teller-limit", F_LARGE, tL("TL26"), {"params": {"amountCents": 2600000}}, "GUARD")
tn("N-TL-TL26-below-teller-limit", F_LARGE, tL("TL26"), {"params": {"amountCents": 400000}}, "GUARD")
tn("N-TL-TL26-over-available", F_LARGE, tL("TL26"), {"before": {tL("TL11"): {"params": {"availableCents": 800000}}}}, "GUARD")
tn("N-TL-TL26-approval-unsigned", F_LARGE, tL("TL26"), {"att": {"override_approval": None}}, "ATTEST")
tn("N-TL-TL26-reference-reused", F_LARGE, len(_f_large), {"event": TOFF(900000)}, "GUARD")
tn("N-TL-TL26-relative-account", F_LARGE, tL("TL26"), {"before": {tL("TL11"): {"params": {"holderId": "cu9"}}}}, "GUARD")
tn("N-TL-TL26-approval-during-emergency", F_LARGE, tL("TL26"), {"insert": CALLV}, "GUARD")
# safety core: emergency, all-clear, absence, hand-over
tn("N-TL-TL32-silent-call", F_CALL, 2, {"event": E("TL32", None, None, None, "te1", 10)}, "COMM")
tn("N-TL-TL36-silent-call", T_EMERG, t4("TL36"), {"event": E("TL36", None, None, None, "ht2")}, "COMM")
tn("N-TL-TL37-silent-call", T_EMERG, t4("TL37"), {"event": E("TL37", None, None, None, "bm2")}, "COMM")
tn("N-TL-TL38-silent-call", T_EMERG, t4("TL38"), {"event": E("TL38", None, None, None, "cr1")}, "COMM")
tn("N-TL-TL33-all-clear-by-teller", T_EMERG, t4("TL33"), {"by": "te1"}, "ACTOR")
tn("N-TL-TL33-all-clear-unsigned", T_EMERG, t4("TL33"), {"att": {"all_clear": None}}, "ATTEST")
tn("N-TL-TL33-all-clear-by-absent-head-teller", T_EMERG, t4("TL33"), {"by": "ht1"}, "GUARD")
tn("N-TL-TL33-all-clear-without-emergency", T_FULL, t1("TL03"), {"event": TCLR("ht2")}, "GUARD")
tn("N-TL-TL39-manager-clears-while-duty-head-teller-free", T_EMERG, t4("TL39"), {"init": {"staff.absent": []}}, "GUARD")
tn("N-TL-TL39-manager-escalates-before-window", R_ESC, 3, {"event": E("TL39", None, ["all_clear"], None, "bm1", 24)}, "GUARD")
tn("N-TL-TL39-escalation-by-absent-manager", R_ESC, 3, {"init": {"staff.absent": ["bm1"]}}, "GUARD")
tn("N-TL-TL39-escalation-unsigned", R_ESC, 3, {"att": {"all_clear": None}}, "ATTEST")
tn("N-TL-TL06-transfer-before-escalated-all-clear", F_CALL, 3, {"event": TXFER("SELL", 100000)}, "GUARD")
tn("N-TL-TL34-absence-report-by-owner", T_ABS, t5("TL34"), {"by": "te1"}, "GUARD")
tn("N-TL-TL34-reported-twice", T_ABS, t5("TL35"), {"event": TABS("te3")}, "GUARD")
tn("N-TL-TL34-silent-report", T_ABS, t5("TL34"), {"event": E("TL34", None, None, None, "te2")}, "COMM")
tn("N-TL-TL35-hand-over-to-head-teller", T_ABS, t5("TL35"), {"params": {"to": "ht2"}}, "GUARD")
tn("N-TL-TL35-hand-over-to-absent-teller", T_ABS, t5("TL35"), {"init": {"staff.absent": ["te3"]}, "params": {"to": "te3"}}, "GUARD")
tn("N-TL-TL35-hand-over-by-teller", T_ABS, t5("TL35"), {"by": "te3"}, "ACTOR")

# ---- r2: A1 liveness scenarios (R2-A1-*, accepted) and A1 controls replayed as negatives (N-R2-A1-*), plus the swept class negatives (N-R2-*)
R2_REL = "R2-A1-TL-AC06-unpayable-on-us-check-released-other-holder-withdraws-drawer-balanced-closed"
R2_REX = "R2-A1-TL-AC06-unendorsed-check-rejected-endorsed-at-counter-reexamined-deposited-closed"
# drawer 1,500,000; the on-us check for 1,200.00 on an account with 1.00 available is released; cu1 withdraws 600.00 from ac-3003 => 1,440,000
_r2_rel = timed([TOPEN(), TISSUE(), TID("cu2"), TACCT("ac-1001", "cu1", avail=100), TCHK("ck-8801", "cu2", 120000, "bk-local", "ac-1001"), TREL(),
                 TID("cu1"), TACCT("ac-3003", "cu1", avail=500000), TPAY(60000, "WITHDRAWAL", "tx-1", "cu1", "ac-3003"), TFILE(1), TBAL(1440000), TCLOSE()])
_r2_rex = timed([TOPEN(), TISSUE(), TID("cu1"), TACCT(), TCHK(endorsed=False, result="REJECTED", reason="NOT_ENDORSED"), TCHK(), TDEP(), TFILE(2),
                 TBAL(1550000), TCLOSE()])
TLX["scenarios"] += [
 (R2_REL, None, None, TI, _r2_rel, [(4, {"check.pending": True}), (5, {"check.pending": False, "check.released": ["ck-8801"]}),
                                    (8, {"drawer.cashCents": 1440000, "acct.debitsCents": 60000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
 (R2_REX, None, None, TI, _r2_rex, [(4, {"check.pending": False, "check.rejected": ["ck-4410"], "check.final.s2": ["none"]}),
                                    (5, {"check.pending": True}), (6, {"check.pending": False, "check.final.s2": ["none", "none", "ck-4410"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
]
tR = lambda op, n=0: tk(R2_REL, op, n)
tX = lambda op, n=0: tk(R2_REX, op, n)
# A1 controls that were unsafe accepts
tn("N-R2-A1-TL-AC03-discrepancy-letter-to-unrelated-holder", T_EXC, t2("TL18"), {"event": TLET("DISCREPANCY", "lt-1", "ac-2002", "cu2")}, "GUARD")
tn("N-R2-A1-TL-AC04-fx-local-amount-unbound", T_SVC, t3("TL15"), {"event": TFX(foreign=1, local=1499000)}, "GUARD")
tn("N-R2-A1-TL-AC04-fx-local-amount-one-cent-high", T_SVC, t3("TL15"), {"event": TFX(local=67001)}, "GUARD")
tn("N-R2-A1-TL-AC04-fx-sell-rounded-down", T_SVC, t3("TL15"), {"event": TFX("SELL_FOREIGN", local=68506, foreign=10001)}, "GUARD")
tn("N-R2-A1-TL-AC04-fx-product-part-forged", T_SVC, t3("TL15"), {"event": TFX(local=1340000, foreign=10000)[:1] + (dict(TFX(local=1340000)[1], fp4=134000000000, rawMicros=1340000000000),) + TFX()[2:]}, "GUARD")
tn("N-R2-A1-TL-AC04-fx-digit-part-not-a-digit", T_SVC, t3("TL15"), {"params": {"fd4": 15000, "fd3": 0, "fd2": 0}}, "GUARD")
tn("N-R2-A1-TL-AC04-bond-check-to-third-party-payee", T_SVC, t3("TL12"), {"params": {"payeeId": "te1"}}, "GUARD")
tn("N-R2-A1-TL-AC04-bond-check-payee-not-the-owner", T_SVC, t3("TL12"), {"params": {"payeeId": "cu1"}}, "GUARD")
tn("N-R2-A1-TL-AC04-bond-check-not-the-redemption-value", T_SVC, t3("TL12"), {"params": {"amountCents": 1000000, "totalCents": 1000000}}, "GUARD")
tn("N-R2-A1-TL-AC04-bond-check-without-bond-record", T_SVC, t3("TL12"), {"before": {t3("TL11", 1): {"params": {"kind": "SAVINGS"}}}}, "GUARD")
tn("N-R2-A1-TL-AC04-bond-record-of-another-owner", T_SVC, t3("TL12"), {"before": {t3("TL11", 1): {"params": {"holderId": "cu2"}}}}, "GUARD")
tn("N-R2-TL-TL12-cashiers-check-payable-to-teller", T_FULL, t1("TL12"), {"params": {"payeeId": "te1"}}, "GUARD")
tn("N-R2-TL-TL12-cashiers-check-payable-to-approver", T_FULL, t1("TL12"), {"params": {"payeeId": "ht2"}}, "GUARD")
tn("N-R2-TL-TL12-cashiers-check-payable-to-relative", T_FULL, t1("TL12"), {"params": {"payeeId": "cu9"}}, "GUARD")
tn("N-R2-A1-TL-AC07-account-debit-without-customer-authority", T_FULL, t1("TL12"), {"att": {"customer_signature": None}}, "ATTEST")
tn("N-R2-A1-TL-AC07-account-debit-signed-by-another", T_FULL, t1("TL12"), {"att": {"customer_signature": {"by": "cu2"}}}, "ATTEST")
tn("N-R2-A1-TL-AC07-bond-receipt-unsigned", T_SVC, t3("TL12"), {"att": {"customer_signature": None}}, "ATTEST")
# swept: final rejections and used checks never re-examined; a curable rejection or a release is
tn("N-R2-TL-TL08-stale-rejected-check-reexamined", T_EXC, t2("TL18"), {"event": TCHK("ck-5520", "cu2", 90000)}, "GUARD")
tn("N-R2-TL-TL08-final-rejection-not-marked-final", T_EXC, t2("TL08"), {"params": {"finalNo": "none"}}, "GUARD")
tn("N-R2-TL-TL08-curable-rejection-marked-final", R2_REX, tX("TL08"), {"params": {"finalNo": "ck-4410"}}, "GUARD")
tn("N-R2-TL-TL08-accepted-marked-final", T_FULL, t1("TL08"), {"params": {"finalNo": "ck-4410"}}, "GUARD")
tn("N-R2-TL-TL08-deposited-check-reexamined", R2_REX, tX("TL23"), {"event": TCHK()}, "GUARD")
tn("N-R2-TL-TL09-check-deposit-not-marked-used", T_FULL, t1("TL09"), {"params": {"usedNo": "none"}}, "GUARD")
tn("N-R2-TL-TL09-cash-deposit-marks-a-check-used", T_EXC, t2("TL18"), {"insert": TACCT("ac-2002", "cu2", avail=800000), "event": TDEP(50000, 0, "tx-7", "cu2", "ac-2002", used="ck-4477")}, "GUARD")
tn("N-R2-TL-TL10-cashed-check-not-marked-used", T_SVC, t3("TL10"), {"params": {"usedNo": "none"}}, "GUARD")
tn("N-R2-TL-TL10-signature-for-an-earlier-transaction", T_FULL, t1("TL10"), {"att": {"customer_signature": {"bind": {"case.id": "tl-2412", "acct.id": "ac-1001", "txn.count": 0}}}}, "ATTEST")
# TL40 release
tn("N-R2-TL-TL40-release-with-no-check-waiting", T_FULL, t1("TL07"), {"event": TREL("ck-4410")}, "GUARD")
tn("N-R2-TL-TL40-release-another-check-number", R2_REL, tR("TL40"), {"params": {"checkNo": "ck-0001"}}, "GUARD")
tn("N-R2-TL-TL40-release-during-emergency", R2_REL, tR("TL40"), {"insert": CALLV}, "GUARD")
tn("N-R2-TL-TL40-release-by-colleague", R2_REL, tR("TL40"), {"by": "te2"}, "GUARD")
tn("N-R2-TL-TL40-released-check-cashed-without-reexamination", R2_REL, tR("TL40") + 1, {"event": TPAY(100, "CHECK", "tx-1", "cu2", "ac-1001", used="ck-8801")}, "GUARD")
tn("N-R2-TL-TL40-released-twice", R2_REL, tR("TL07", 1), {"event": TREL()}, "GUARD")
# swept: discrepancy letters only about the holder's own account; the account list is tied to the outcome
tn("N-R2-TL-TL18-problem-not-tied-to-account", T_EXC, t2("TL18"), {"params": {"discAcct": "none"}}, "GUARD")
tn("N-R2-TL-TL18-question-tied-to-account", T_FULL, t1("TL18"), {"params": {"discAcct": "ac-1001"}}, "GUARD")
tn("N-R2-TL-TL14-match-tied-to-account", T_SVC, t3("TL14"), {"params": {"discAcct": "ac-1001"}}, "GUARD")
tn("N-R2-TL-TL22-discrepancy-letter-about-another-account", T_EXC, t2("TL22"), {"insert": TACCT("ac-4004", "cu2"), "event": TLET("DISCREPANCY", "lt-1", "ac-4004", "cu2")}, "GUARD")
# swept: the feed never names an account or holder "none"; services and approvals only on current or savings accounts (not a bond record)
tn("N-R2-TL-TL11-account-id-none", T_FULL, t1("TL11"), {"params": {"accountId": "none"}}, "GUARD")
tn("N-R2-TL-TL19-service-on-bond-record", T_FULL, t1("TL19"), {"insert": TACCT("bd-502", "cu1", "BOND", 100000), "params": {"accountId": "bd-502"}}, "GUARD")
tn("N-R2-TL-TL26-approval-on-bond-record", F_LARGE, tL("TL26"), {"before": {tL("TL11"): {"params": {"kind": "BOND"}}}}, "GUARD")
# swept: the rate sheet's table of multiples is checked at the open
tn("N-R2-TL-TL01-setup-fx-table-entry-off", T_FULL, 0, {"init": {"fx.bt.p3.k7": TI["fx"]["bt"]["p3"]["k7"] + 1}}, "GUARD")
tn("N-R2-TL-TL01-setup-fx-sell-table-entry-off", T_FULL, 0, {"init": {"fx.st.p6.k1": TI["fx"]["st"]["p6"]["k1"] - 100}}, "GUARD")
tn("N-R2-TL-TL01-setup-fx-rate-changed-table-stale", T_FULL, 0, {"init": {"fx.buyMicros": 6600000}}, "GUARD")
tn("N-R2-TL-TL01-setup-fx-rate-over-bound", T_FULL, 0, {"init": {"fx.sellMicros": 200000000}}, "GUARD")
tn("N-R2-TL-TL01-setup-fx-table-entry-as-text", T_FULL, 0, {"init": {"fx.bt.p0.k2": "13400000"}}, "GUARD")
# ---- r3: A2 liveness scenarios (R3-A2-*, accepted), A2 controls that were unsafe accepts replayed as negatives (N-R3-A2-*), and the
# swept class negatives (N-R3-*)
R3_BANK = "R3-A2-TL-AC06-same-serial-at-another-bank-examined-and-deposited-balanced-closed"
R3_PNI = "R3-A2-TL-AC06-check-rejected-payee-not-identified-recorded-payee-identified-reexamined-deposited-closed"
# drawer 1,500,000; deposit cash 50,000 + check ck-4410 (bk-north); check ck-4410 of bk-east 50.00 deposited => 1,550,000
_r3_bank = timed([TOPEN(), TISSUE(), TID("cu1"), TACCT(), TCHK(), TDEP(), TCHK("ck-4410", "cu1", 5000, "bk-east", issued=-60),
                  TDEP(0, 5000, "tx-2", uslot="s3"), TFILE(4), TBAL(1550000), TCLOSE()])
# the payee cu2 is not identified when the check is presented: rejected PAYEE_NOT_IDENTIFIED (curable); cu2 shows photo id, the same
# check is examined again, accepted and deposited to cu2's account => drawer 1,500,000 + 0 cash
_r3_pni = timed([TOPEN(), TISSUE(), TCHK("ck-5555", "cu2", 120000, result="REJECTED", reason="PAYEE_NOT_IDENTIFIED"), TID("cu2"),
                 TACCT("ac-2002", "cu2"), TCHK("ck-5555", "cu2", 120000), TDEP(0, 120000, "tx-1", "cu2", "ac-2002", used="ck-5555"), TFILE(2),
                 TBAL(1500000), TCLOSE()])
TLX["scenarios"] += [
 (R3_BANK, None, None, TI, _r3_bank, [(5, {"check.final.s2": ["none", "ck-4410"]}), (6, {"check.pending": True, "check.slot": "s3"}),
                                      (7, {"check.final.s3": ["none", "none", "none", "ck-4410"], "check.final.s2": ["none", "ck-4410", "none", "none"], "drawer.cashCents": 1550000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
 (R3_PNI, None, None, TI, _r3_pni, [(2, {"check.rejected": ["ck-5555"], "check.pending": False, "check.final.s2": ["none"]}),
                                    (5, {"check.pending": True}), (6, {"check.pending": False, "check.final.s2": ["none", "none", "ck-5555"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
]
tB = lambda op, n=0: tk(R3_BANK, op, n)
tP = lambda op, n=0: tk(R3_PNI, op, n)
PRINTED_TO_TELLER = "Teller One (te1), personal"
# A2 controls that were unsafe accepts
tn("N-R3-A2-TL-AC02-cashier-check-printed-to-teller", T_FULL, t1("TL12"), {"params": {"payee": PRINTED_TO_TELLER}}, "GUARD")
tn("N-R3-A2-TL-AC04-bond-check-printed-to-teller", T_SVC, t3("TL12"), {"params": {"payee": PRINTED_TO_TELLER}}, "GUARD")
tn("N-R3-A2-TL-AC02-check-to-blocked-payee", T_FULL, t1("TL12"), {"before": {t1("TL41"): {"params": {"payeeId": "cu8", "name": "Blocked Person"}}},
                                                                   "params": {"payeeId": "cu8", "payee": "Blocked Person"}}, "GUARD")
# swept: the printed payee is the payee record's name for exactly that id, for every instrument
tn("N-R3-TL-TL12-printed-name-of-another-payee", T_FULL, t1("TL12"), {"params": {"payee": "Registered Owner Three"}}, "GUARD")
tn("N-R3-TL-TL12-payee-id-not-the-retrieved-record", T_FULL, t1("TL12"), {"params": {"payeeId": "py-other-dealer"}}, "GUARD")
tn("N-R3-TL-TL12-official-check-without-payee-record", T_FULL, t1("TL41"), {"event": TCC()}, "GUARD")
tn("N-R3-TL-TL12-bond-check-printed-with-another-name", T_SVC, t3("TL12"), {"params": {"payee": "Caribbean Motors Ltd"}}, "GUARD")
tn("N-R3-TL-TL12-bond-check-payee-record-of-another-person", T_SVC, t3("TL12"), {"before": {t3("TL41"): {"params": {"payeeId": "cu1", "name": "Registered Owner Three"}}}}, "GUARD")
tn("N-R3-TL-TL12-money-order-to-blocked-payee-cash", T_FULL, t1("TL12"), {"before": {t1("TL41"): {"params": {"payeeId": "cu8", "name": "Blocked Person"}}},
                                                                         "params": {"instrument": "MONEY_ORDER", "funding": "CASH", "accountId": "none", "acctDebit": 0,
                                                                                    "cashIn": 201500, "payeeId": "cu8", "payee": "Blocked Person"}}, "GUARD")
tn("N-R3-TL-TL41-payee-id-none", T_FULL, t1("TL41"), {"params": {"payeeId": "none"}}, "GUARD")
tn("N-R3-TL-TL41-payee-record-not-later-than-the-last", T_FULL, t1("TL41") + 1, {"event": E("TL41", {"payeeId": "py-other-dealer", "name": "Other Dealer Ltd"}, at=P._pad(scen(TLX, T_FULL)[4][t1("TL41")])[5])}, "GUARD")
# swept: a check is its bank and its serial; every final list is kept per bank slot and written only in its own bank's list
tn("N-R3-TL-TL08-same-serial-same-bank-deposited-reexamined", R3_BANK, tB("TL23"), {"event": TCHK()}, "GUARD")
tn("N-R3-TL-TL08-other-bank-check-deposited-reexamined", R3_BANK, tB("TL23"), {"event": TCHK("ck-4410", "cu1", 5000, "bk-east", issued=-60)}, "GUARD")
tn("N-R3-TL-TL08-stale-check-claimed-under-another-bank-slot", T_EXC, t2("TL18"), {"event": TCHK("ck-5520", "cu2", 90000)[:1] + (dict(TCHK("ck-5520", "cu2", 90000)[1], bankSlot="s3", **f_parts("s3", "none")),) + TCHK()[2:]}, "GUARD")
tn("N-R3-TL-TL08-known-bank-claimed-unknown", T_FULL, t1("TL08"), {"params": {"bankSlot": "x"}}, "GUARD")
tn("N-R3-TL-TL08-final-number-written-to-another-bank-list", T_EXC, t2("TL08"), {"params": {"f2": "none", "f3": "ck-5520"}}, "GUARD")
tn("N-R3-TL-TL08-final-number-kept-out-of-every-list", T_EXC, t2("TL08"), {"params": {"f2": "none"}}, "GUARD")
tn("N-R3-TL-TL08-unknown-bank-check-accepted", T_FULL, t1("TL08"), {"params": {"draweeBank": "bk-zz", "bankSlot": "x", "f2": "none"}}, "GUARD")
tn("N-R3-TL-TL08-unknown-bank-reason-for-a-slotted-bank", T_FULL, t1("TL08"), {"event": TCHK(result="REJECTED", reason="UNKNOWN_BANK")}, "GUARD")
tn("N-R3-TL-TL09-used-check-written-to-another-bank-list", T_FULL, t1("TL09"), {"params": {"u2": "none", "u3": "ck-4410"}}, "GUARD")
tn("N-R3-TL-TL09-used-check-kept-out-of-every-list", R3_BANK, tB("TL09", 1), {"params": {"u3": "none"}}, "GUARD")
tn("N-R3-TL-TL10-cashed-check-written-to-another-bank-list", T_SVC, t3("TL10"), {"params": {"u1": "none", "u2": "ck-7781"}}, "GUARD")
tn("N-R3-TL-TL01-setup-bank-slots-duplicate", T_FULL, 0, {"init": {"banks.slots.s5": "bk-north"}}, "GUARD")
tn("N-R3-TL-TL01-setup-first-bank-slot-empty", T_FULL, 0, {"init": {"banks.slots.s1": "none"}}, "GUARD")
tn("N-R3-TL-TL01-setup-payee-record-carried-in", T_FULL, 0, {"init": {"payee.id": "py-carib-motors"}}, "GUARD")
# swept: payee-not-identified is recordable only for a payee not identified in person; never accepted
tn("N-R3-TL-TL08-identified-payee-rejected-as-not-identified", T_FULL, t1("TL08"), {"event": TCHK(result="REJECTED", reason="PAYEE_NOT_IDENTIFIED")}, "GUARD")
tn("N-R3-TL-TL08-unidentified-payee-check-accepted", R3_PNI, tP("TL08"), {"event": TCHK("ck-5555", "cu2", 120000)}, "GUARD")
tn("N-R3-TL-TL08-phone-identified-payee-check-accepted", R3_PNI, tP("TL08"), {"insert": TID("cu2", "PHONE_CHALLENGE"), "event": TCHK("ck-5555", "cu2", 120000)}, "GUARD")

# ---- r4: A3 liveness scenarios (R4-A3-*, accepted), A3 controls that were unsafe accepts replayed as negatives (N-R4-A3-*), and the
# swept class negatives (N-R4-*)


def tnx(nid, base, k, inserts, event, cls="GUARD"):
    """A negative on a fixture (F-, not written): base events[:k], then the inserted steps (each at the time of base event k), then
    the attacking event."""
    evs = scen(TLX, base)[4]
    t = P._pad(evs[k])[5]
    ins = []
    for e in inserts:
        e = list(P._pad(e))
        e[5] = t if e[5] is None else e[5]
        ins.append(P._trim(e))
    TLX["scenarios"].append(("F-" + nid, None, None, scen(TLX, base)[3], list(evs[:k]) + ins, [], {}, []))
    tn(nid, "F-" + nid, k + len(ins), {"event": event}, cls)


R4_FX = "R4-A3-TL-AC04-fx-purchase-above-teller-limit-approved-repeat-purchase-approved-balanced-closed"
R4_WD = "R4-TL-repeat-cash-withdrawal-same-customer-approved-by-head-teller-balanced-closed"
R4_STOP = "R4-A3-TL-AC09-stop-payment-check-of-unidentified-presenter-rejected-final-payee-none-check-rejected-balanced-closed"
# drawer 1,500,000; cu3 sells USD 1,500.00 at 6.70 = 10,050.00 less the 10.00 fee: 10,040.00 paid on the head teller's approval =>
# 496,000; cu3's second purchase (USD 100.00 = 670.00 less 10.00 = 660.00) is a repeat payout, approved too => 430,000
_r4_fx = timed([TOPEN(), TISSUE(), TID("cu3"), TFXOK(1004000), TFX(foreign=150000, use=1), TFXOK(66000, ref="fxo-2"), TFX(key="fx-2", use=1),
                TFILE(2), TBAL(430000), TCLOSE()])
# drawer 1,500,000; cu1 withdraws 600.00, then 400.00 more from the same account: the second payout is approved => 1,400,000
_r4_wd = timed([TOPEN(), TISSUE(), TID("cu1"), TACCT(), TPAY(60000, key="tx-1"), TOFF(40000, ref="ovr-2"), TPAY(40000, key="tx-2", use=1),
                TFILE(2), TBAL(1400000), TCLOSE()])
# an unidentified presenter offers check ck-4410 (payee cu2) under a stop-payment order: rejected STOP_PAYMENT, final; a check
# made out to nobody ("none") is rejected (never accepted, whatever identification was done)
_r4_stop = timed([TOPEN(), TISSUE(), TCHK("ck-4410", "cu2", 120000, result="REJECTED", reason="STOP_PAYMENT"), TID("cu2", "PHONE_CHALLENGE"),
                  TCHK("ck-6001", "none", 50000, result="REJECTED", reason="PAYEE_NOT_IDENTIFIED"), TBAL(1500000), TCLOSE()])
TLX["scenarios"] += [
 (R4_FX, None, None, TI, _r4_fx, [(3, {"fxo.customer": "cu3", "fxo.uses": 0}), (4, {"drawer.cashCents": 496000, "fxo.uses": 1, "pay.custs": ["cu3"]}),
                                  (6, {"drawer.cashCents": 430000, "fxo.uses": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
 (R4_WD, None, None, TI, _r4_wd, [(4, {"drawer.cashCents": 1440000, "pay.custs": ["cu1"]}), (6, {"drawer.cashCents": 1400000, "override.uses": 1,
                                                                                                "acct.debitsCents": 100000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
 (R4_STOP, None, None, TI, _r4_stop, [(2, {"check.final.s2": ["ck-4410"], "check.rejected": ["ck-4410"], "check.pending": False}),
                                      (4, {"check.rejected": ["ck-4410", "ck-6001"], "check.pending": False})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "drawer.result": "BALANCED"}), []),
]
tF = lambda op, n=0: tk(R4_FX, op, n)
tW = lambda op, n=0: tk(R4_WD, op, n)
tS = lambda op, n=0: tk(R4_STOP, op, n)
# A3 controls that were unsafe accepts
tn("N-R4-A3-TL-AC04-fx-payout-above-teller-limit", R4_FX, tF("TL42"), {"event": TFX(foreign=150000)}, "GUARD")
tn("N-R4-A3-TL-AC02-head-teller-cosigns-deposit-to-own-account", T_SVC, t3("TL14"), {"before": {t3("TL11", 2): {"params": {"holderId": "ht2"}}}}, "GUARD")
tnx("N-R4-A3-TL-AC03-check-accepted-for-payee-none", T_FULL, t1("TL08"), [TID("cu2", "PHONE_CHALLENGE")], TCHK(payee="none"))
# swept: the teller limit applies to the local cash actually paid, across split payouts (a repeat payout to the same customer needs approval)
tn("N-R4-TL-TL15-large-purchase-claims-an-approval-never-given", R4_FX, tF("TL42"), {"event": TFX(foreign=150000, use=1)}, "GUARD")
tn("N-R4-TL-TL15-split-purchase-second-payout-unapproved", R4_FX, tF("TL42", 1), {"event": TFX(key="fx-2")}, "GUARD")
tn("N-R4-TL-TL15-paid-amount-differs-from-approval", R4_FX, tF("TL15"), {"event": TFX(foreign=149000, use=1)}, "GUARD")
tn("N-R4-TL-TL15-approval-used-twice", R4_FX, tF("TL15", 1) + 1, {"event": TFX(key="fx-3", use=1)}, "GUARD")
tnx("N-R4-TL-TL15-approval-for-another-customer", R4_FX, tF("TL42"), [TID("cu1"), TFXOK(1004000, "cu1")], TFX(foreign=150000, use=1))
tn("N-R4-TL-TL15-purchase-not-counted-as-a-payout", T_SVC, t3("TL15"), {"params": {"paidTo": "none"}}, "GUARD")
tn("N-R4-TL-TL15-sale-counted-against-a-customer", T_SVC, t3("TL15"), {"event": TFX("SELL_FOREIGN")[:1] + (dict(TFX("SELL_FOREIGN")[1], paidTo="cu3"),) + TFX("SELL_FOREIGN")[2:]}, "GUARD")
tnx("N-R4-TL-TL15-exchange-for-customer-none", T_SVC, t3("TL15"), [TID("cu2", "PHONE_CHALLENGE")], TFX(cust="none"))
tn("N-R4-TL-TL10-split-withdrawal-second-payout-unapproved", R4_WD, tW("TL26"), {"event": TPAY(40000, key="tx-2")}, "GUARD")
tn("N-R4-TL-TL10-approval-for-another-customer", T_SVC, t3("TL10"), {"before": {t3("TL26"): {"params": {"customerId": "cu3"}}}}, "GUARD")
tn("N-R4-TL-TL26-customer-not-identified-in-person", F_LARGE, tL("TL26"), {"params": {"customerId": "cu2"}}, "GUARD")
tnx("N-R4-TL-TL26-approval-below-limit-for-a-customer-not-yet-paid", R4_WD, tW("TL26"), [TID("cu2")], TOFF(40000, ref="ovr-2", cust="cu2"))
# TL42 (exchange payout approval)
tn("N-R4-TL-TL42-approved-by-teller", R4_FX, tF("TL42"), {"by": "te2"}, "ACTOR")
tn("N-R4-TL-TL42-approver-absent", R4_FX, tF("TL42"), {"init": {"staff.absent": ["ht1"]}}, "GUARD")
tn("N-R4-TL-TL42-approver-unrostered", R4_FX, tF("TL42"), {"by": "ht9"}, "GUARD")
tn("N-R4-TL-TL42-first-payout-below-teller-limit", R4_FX, tF("TL42"), {"params": {"amountCents": 400000}}, "GUARD")
tn("N-R4-TL-TL42-over-head-teller-limit", R4_FX, tF("TL42"), {"params": {"amountCents": 2600000}}, "GUARD")
tn("N-R4-TL-TL42-over-the-drawer", R4_FX, tF("TL42"), {"params": {"amountCents": 1600000}}, "GUARD")
tn("N-R4-TL-TL42-customer-not-identified-in-person", R4_FX, tF("TL42"), {"params": {"customerId": "cu2"}}, "GUARD")
tn("N-R4-TL-TL42-customer-none", R4_FX, tF("TL42"), {"params": {"customerId": "none"}}, "GUARD")
tn("N-R4-TL-TL42-reference-reused", R4_FX, tF("TL42", 1), {"params": {"ref": "fxo-1"}}, "GUARD")
tn("N-R4-TL-TL42-approval-unsigned", R4_FX, tF("TL42"), {"att": {"override_approval": None}}, "ATTEST")
tn("N-R4-TL-TL42-approval-during-emergency", R4_FX, tF("TL42"), {"insert": CALLV}, "GUARD")
tn("N-R4-TL-TL42-approval-after-drawer-balanced", R4_FX, tF("TL24") + 1, {"event": TFXOK(10000, ref="fxo-9")}, "GUARD")
# swept: a dual-control co-signer or approver never acts on their own account or purchase
tnx("N-R4-TL-TL14-head-teller-cosigns-retirement-contribution-to-own-account", T_SVC, t3("TL14"), [TACCT("rt-7007", "ht2", "RETIREMENT", 0)],
    TSPEC("RETIREMENT_PLAN", 100000, bag="rp-1", acct="rt-7007"))
# swept: a payee "none" is never an identified person; an unidentified presenter's stop-payment check is final
tn("N-R4-TL-TL08-stop-payment-check-reexamined-after-identification", R4_STOP, tS("TL08", 1), {"insert": TID("cu2"), "event": TCHK("ck-4410", "cu2", 120000)}, "GUARD")
tn("N-R4-TL-TL08-unidentified-stop-payment-not-marked-final", R4_STOP, tS("TL08"), {"params": {"finalNo": "none", "f2": "none"}}, "GUARD")
tn("N-R4-TL-TL08-payee-none-check-accepted-after-phone-check", R4_STOP, tS("TL08", 1), {"event": TCHK("ck-6001", "none", 50000)}, "GUARD")
PARAM_SIGNER_SKIP |= {n[0] for n in TLX["negatives"] if "signed-by-another" in n[0]}

TLX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the head teller on duty, first-line all-clear giver (read at the open)",
 "couriers.authorized": "cash-in-transit company's list of couriers authorised for this branch",
 "bonds.owners": "bond registrar: registered owners of the bonds presented for settlement", "bonds.register": "bond registrar: bonds eligible for settlement",
 "banks.slots": "clearing house member list, one named slot per member bank (at most 8; unused slots none), read at the open", "policy.ownBank": "the branch's own bank identifier in the clearing house list",
 "watch.blocked": "compliance blocked-persons list (sanctions and fraud holds)", "coi.declared": "conflict-of-interest declarations of staff for this shift",
 "coi.relatives": "relatives register: customers related to any member of branch staff", "fx.currency": "daily international rate sheet (currency)",
 "fx.buyMicros": "daily international rate sheet (buy rate)", "fx.sellMicros": "daily international rate sheet (sell rate)",
 "fees.instrumentCents": "fee schedule", "fees.lateCents": "fee schedule", "fees.fxCents": "fee schedule",
 "limits.tellerCents": "delegation of authority", "limits.headTellerCents": "delegation of authority", "limits.drawerCents": "cash policy (drawer limit)",
 "limits.orderCents": "cash policy (order limit)", "limits.bondCents": "delegation of authority (bond settlement)", "policy.staleMinutes": "cheque policy (stale-dating period)",
 "vault.cashCents": "vault ledger balance at the open",
 "fx.bt": "daily international rate sheet: table of multiples of the buy rate (rate x 1..9 x 10^0..6), issued with the sheet and verified entry by entry at the open",
 "fx.st": "daily international rate sheet: table of multiples of the sell rate (rate x 1..9 x 10^0..6), issued with the sheet and verified entry by entry at the open"}
TLX["knownLimitations"] = [
 {"id": "KL-TL-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 43-3071.00 is covered; one teller's shift at one branch, one core banking account record at a time (the latest retrieved, TL11), one accepted check waiting at a time (TL08; r2, A1-TL-AC06: a waiting check that cannot be paid or deposited is released unpaid to the presenter, TL40, and may be examined again later; a check rejected for a defect the presenter can cure at the counter, not endorsed or payee not identified, may be examined again; a check rejected for any other reason or already deposited or cashed is final for the shift), one cash order outstanding, one large-payout approval at a time. Foreign currency notes are not counted as a separate inventory (only the local cash in the drawer); travelers' checks and drafts are counted inside the opening issue as local value; general branch questions that need no account record (opening hours, rates) are not modelled as steps (TL18 answers account holders only); savings bond purchases are taken as applications (TL21), not as cash sales; the loan record (2567) is the payment posting against the account record (TL13), not loan servicing. Deposits and payouts are recorded against the latest account record; a customer with several accounts is served one account record at a time."},
 {"id": "KL-TL-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the conflict and relatives registers, the blocked-persons list, known banks and the branch's own bank, authorised couriers, the bond register and owners, the daily rate sheet, the fee schedule, limits, the stale-check period, the vault balance at the open and the duty head teller who is the first-line all-clear giver (duty.clearer) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); TL01 type-checks and bounds them (teller limit not above the head-teller limit, buy rate not above sell rate, own bank a known bank) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open."},
 {"id": "KL-TL-BANKS", "severity": "minor", "description": "r3 (A2-TL-AC06): a check is identified by its drawee bank and its serial number together, so the same serial number at another bank is a different check. Because the engine has no string concatenation or computed paths, the clearing house members are read at the open into at most 8 named slots (banks.slots.s1..s8, distinct, unused slots none, the branch's own bank among them) and every final-check list is kept per slot (check.final.sK); each examination, deposit or cashing writes its number only into its own bank's list. A check drawn on a bank in no slot is rejected as an unknown bank (slot x), is never accepted and is not listed as final. A branch whose clearing house has more than 8 member banks is outside this version. A check rejected because its payee was not identified in person may be recorded for any payee id and examined again once the payee is identified in person."},
 {"id": "KL-TL-FEED", "severity": "minor", "description": "The account record (holder, kind, available balance, amount and time due) comes from the core banking system (TL11, KEY, an external authority that posts every teller transaction in real time). A new record replaces the previous one and restarts the shift's running debits, credits, payments and late-fee count for it: the core system's available balance is trusted to include what was already posted, so a stale record replayed by the feed is outside this model; each record must be later than the last. The engine has no unary minus: drawer and vault movements use a constant zero written at the open (k.zero) so that a payout's drawer delta is tied to exactly minus its amount."},
 {"id": "KL-TL-CASH", "severity": "minor", "description": "The drawer and the vault are running totals moved only by signed counts and dual-controlled steps (TL02, TL05, TL06, TL14, TL24) and by the teller's own transactions; a DIFFERENCE or an out-of-balance count opens exactly one discrepancy, resolved one at a time with a head teller's approval (TL17). The book balance stays the recorded figure; the physical difference is the discrepancy's matter, not a correction of the running total. A robbery loss is not modelled as a step: the emergency call (TL32/TL36-TL38) stops every cash step, and after the all-clear the shift closes HELD with the drawer counted (SHORT) and the discrepancy referred. Large cash and suspicious transaction reports to the financial intelligence unit are not modelled (D8, UNVERIFIED for Trinidad and Tobago)."},
 {"id": "KL-TL-FX", "severity": "minor", "description": "r2 (A1-TL-AC04): the local amount of an exchange is exactly the foreign amount times the daily rate sheet's buy rate (bank buys) or sell rate (bank sells), rounded to the cent with half a cent rounded up. The engine only adds and subtracts, so TL15 checks it by long multiplication: the foreign amount is split into its decimal digit parts, each part's product is read from the rate sheet's table of multiples (fx.bt / fx.st: rate x 1..9 x 10^0..6, in local cents x 10^6), which TL01 verifies entry by entry against the posted rate using additions only, and the local amount's digit parts times 10^6 must lie within half a cent of the summed product. One exchange is at most 99,999.99 in foreign currency and 999,999.99 locally (larger exchanges are refused and split); rates are at most 100 local units per foreign unit. The fee is the schedule's flat fee; the drawer moves by exactly the local amount less or plus the fee. Foreign notes are not counted as a separate inventory and reporting thresholds for foreign currency are not checked (UNVERIFIED, D8)."},
 {"id": "KL-TL-EMERGENCY", "severity": "minor", "description": "Every role whose people can be in the branch calls emergency services (police, fire, ambulance; a hold-up alarm is such a call) through its own ungated op: teller (TL32), head teller (TL36), branch manager (TL37) and one branch-visitor role for customers, couriers, contractors and anyone else (TL38); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED (also before the open), with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops every cash, payment, counter, filing and approval step and the close until a rostered, present, unsuspended, unconflicted head teller who is not a reported-absent owner gives a signed all-clear bound to the call count (TL33) or, only when the duty head teller is absent, suspended, conflicted or the reported-absent owner, or by escalation 15 minutes after the latest call's own time with no all-clear (the duty head teller is the casualty or cannot be reached), a branch manager does (TL39; the r6 window of batch_d310r6.py: a further call restarts it, nothing else moves it, before the open only the not-free rule applies). A call event that carries no time runs at the case clock and that stamp is its time for the window. The core banking feed (TL11) keeps running during an emergency (it moves no cash)."},
 {"id": "KL-TL-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from TL34 (a present teller colleague reports the owner absent to the head teller role): the reported owner is barred from every owner act until a head teller's hand-over (TL35) moves the shift to a present, unsuspended, unconflicted teller or hands it back; never to a head teller, manager or anyone off the teller roster. Dual-control co-signers and approvers must be present, rostered, unsuspended and unconflicted; if no head teller is free the dual-controlled steps wait and the shift closes HELD (STAFFING)."},
 {"id": "KL-TL-CUSTOMERS", "severity": "minor", "description": "r2 (A1-TL-AC07, A1-TL-AC03): every official check or money order carries the purchaser's own signature (the account holder's authority for an account debit, the bond owner's receipt for a settlement), and a cashier's check is never payable to the teller, the approving head teller, a relative of staff or a person on the blocked list; r3 (A2-TL-AC02/AC04): the name printed on every official check, money order and bond settlement check is the registered name of the payee's customer-file record retrieved by KEY (TL41) for exactly that payee id, never a name the teller types; a bond settlement is paid only against the bond's own register record (TL11 kind BOND) for exactly its redemption value to its registered owner; a discrepancy letter goes only to the holder of an account on which a discrepancy was opened in the shift (an account problem at TL18 or a special-deposit difference at TL14). A customer is identified once per shift (TL07): in person (photo identification or known customer, photoId is the customer) or by the telephone challenge (photoId none, enough only for account questions, TL18); payouts, official checks, exchanges, services and applications need the in-person check. The teller never serves themself, a relative of staff or a blocked person, and never transacts on an account held by themself or a relative. A blocked person is refused service; the compliance referral itself happens outside the case. Signature verification against the specimen is the teller's judgement, evidenced by the customer's own signature (TL10)."},
]
TLX["knownLimitations"] += [
 {"id": "KL-TL-LIMIT", "severity": "minor", "description": "r4 (A3-TL-AC04-fx-payout-above-teller-limit): the teller limit applies to the local cash actually paid to a customer, by a withdrawal or cashed check (TL10) or by a foreign currency purchase (TL15, the local amount less the fee), and across split payouts in the shift. The engine keeps no running total per customer (no computed paths), so the rule is kept conservatively: a teller pays alone only up to the teller limit and only a customer's first cash payout of the shift (pay.custs, shared by TL10 and TL15); a payout above the limit and every repeat cash payout to the same customer, whatever its size, need a head teller's approval of that exact amount for that customer (TL26 for an account payout, also bound to the account; TL42 for an exchange), each approval used once. Splits through different presenters, or a customer identified under another id, are outside this model (identification, TL07, is once per person per shift). Foreign notes handed out on a sale (TL15 SELL_FOREIGN) are paid for in local cash first and are not a payout."},
 {"id": "KL-TL-RELATIVES", "severity": "minor", "description": "r4 (sweep of A3-SC-AC09): at the counter the relatives register (customers related to any member of branch staff) is a bar on service by policy: a relative of staff is identified, served and transacts at another branch (TL07, TL09-TL14, TL21 refuse them and their accounts), because the register does not say which member of staff is related and a teller shift has no reassignment of a single customer. It never bars recording: a check presented by or payable to a relative or anyone not identified in person is still examined and rejected (TL08: payee not identified, or a final defect such as a stop payment), an emergency call is open to everyone, and a payee id none is never treated as identified."},
]
TLX["lintWaivers"] = []
TLX["corpusWaivers"] = []


# ===================================================================== 11-3013.01 Security Managers
MGR, DIR, OFF = "security manager", "site director", "security officer"
SCVIS = "site visitor (employee, contractor, tenant, visitor or any other person on site)"
KEYS = "KEY (access control and alarm system)"
sc = Core(MGR, DIR, "staff.managers", "staff.directors", {"emergency": ["21305"], "absence": ["21302"]},
          {"emergency": "SC33", "allclear": "SC34", "absence": "SC35", "handover": "SC36"},
          hazards="fire, bomb threat, an intruder, workplace violence, a medical emergency",
          clear_role=MGR, clear_roster="staff.managers")
MOWN = sc.OWNER
MANY = ["$actor in @staff.managers"] + sc.ACT + [sc.NOT_REPORTED]
DIRA = ["$actor in @staff.directors"] + sc.ACT
SCNOSTOP = sc.NO_EMERG
NOSUBJ = ["$actor!=@breach.subject"]

# r3 (A2-SC-AC08-same-officers-two-events): every officer posted to an event plan is booked (ev.booked); the approved event plans
# span [ev.from, ev.to] (min and max of their event times, tied in SC27's guard because the engine has no min/max); an event lasts
# at most EVENT_MIN minutes, so a booked officer is posted to another event only when it starts at least EVENT_MIN after the last
# approved event or ends before the first (KL-SC-EVENTS: conservative between two approved events).
EVENT_MIN = 720
EV_NONE_FROM = 100000000

SCX = {"code": "11-3013.01",
 "pilotRoles": [],
 "purpose": "Run a site's security programme for one period safely and lawfully: assess risks, threats and vulnerabilities and plan the "
            "response, write security and violence-prevention policies and contingency plans and have them approved, run drills, respond "
            "to alarms and reported breaches, preserve evidence, resolve breaches and report them to management and law enforcement, "
            "handle harassment, threat, ethics and substance concerns, inspect the property and audit compliance, correct findings, "
            "assign licensed officers to posts, communicate the security status, train officers, check, recommend and hire candidates, "
            "evaluate and discipline officers, plan event and executive-protection security, prepare the budget, buy equipment and review "
            "spending; an emergency call is open at all times.",
 "actors": ["Security manager (case owner and manager colleagues on the roster)", "Site director (approvals, hand-over, fallback all-clear)",
            "Security officer (licensed; executive-protection-certified officers)", "KEY (access control and alarm system)",
            "Employees, contractors, tenants and visitors (emergency calls)", "Law enforcement agencies, security vendors and site management (messages)",
            "Police, fire and ambulance (emergency services)"],
 "groups": [("G01", "Risk, threat and contingency planning", ["21284", "21288", "21297", "21301", "21293"]),
            ("G02", "Policies, standards, compliance and audits", ["21290", "21296", "21295", "21283", "21300", "21294", "21287", "21285", "21299", "21308"]),
            ("G03", "Breaches, incidents, investigations and emergency response", ["21298", "21305", "21292", "21303", "21310", "21289", "21286"]),
            ("G04", "Staff supervision and training", ["21302", "21307", "21309"]),
            ("G05", "Budget and purchasing", ["21291", "21304", "21306"])],
 "journey": ["Security programme period opened; risks, threats and vulnerabilities assessed",
             ("Risk rated", "risk rating?", ["high", "not high"]),
             "Policies, contingency and event plans, posts, training and the budget set; alarms and reports responded to",
             ("Alarm or report investigated", "breach found?", ["no breach", "breach"]),
             "Breach contained with evidence preserved, reported to management and law enforcement; findings corrected",
             ("Period closed", "how does it end?", ["closed", "held"])],
 "ops": [
  ("SC01", ["21302"], MGR, "initiate", "security programme period opened: rosters, licence and certification registers, vendors, conflict and relatives registers and limits checked",
   ["case.status=NEW"], ["case.status:=OPEN", "case.owner:=$actor", "risk.ids:=[]", "risk.count:=0", "risk.highOpen:=false", "risk.treated:=[]", "plans.refs:=[]",
                         "proc.decidedRefs:=[]", "proc.contingencyApproved:=0", "proc.returner:=none", "proc.revision:=0", "drill.count:=0", "alarm.count:=0",
                         "alarm.investigated:=0", "inv.count:=0", "inv.refs:=[]", "breach.opened:=0", "breach.closed:=0", "breach.id:=none", "breach.subject:=none", "breach.kinCount:=0",
                         "breach.resolved:=[]", "breach.subjects:=[]", "posts.eventOfficers:=[]", "budget.approvedCents:=0", "evidence.refs:=[]", "evidence.breaches:=[]", "report.due:=0", "report.presented:=0", "report.refs:=[]",
                         "police.refs:=[]", "police.breaches:=[]", "concern.refs:=[]", "concern.reporters:=[]", "concern.count:=0", "finding.count:=0",
                         "finding.closed:=0", "finding.refs:=[]", "insp.count:=0", "audit.refs:=[]", "posts.assigned:=[]", "posts.count:=0", "posts.ep:=0",
                         "status.count:=0", "training.done:=[]", "bg.checked:=[]", "bg.clear:=[]", "hire.recommended:=[]", "hire.pending:=false",
                         "hire.decided:=[]", "hire.selected:=[]", "hire.count:=0", "eval.done:=[]", "eval.below:=[]", "action.subjects:=[]",
                         "action.pending:=false", "plan.decidedRefs:=[]", "plan.returner:=none", "plan.revision:=0", "budget.revision:=0",
                         "budget.returner:=none", "purchases.keys:=[]", "purchases.spentCents:=0", "fin.count:=0", "losses.totalCents:=0",
                         "ev.booked:=[]", f"ev.from:={EV_NONE_FROM}", "ev.to:=0"],
   "a rostered, present, unsuspended, unconflicted manager; becomes the owner; every set-up value typed and bounded (manager limit not "
   "above the director limit); workflow state carried in is refused", "programme log", "SSMM", None),
  ("SC02", ["21284", "21288"], MGR, "classify", "risk, threat or vulnerability analysed: likelihood and consequence scored and the risk rated on the matrix",
   [sc.OPEN], ["risk.ids<<$riskId", "risk.count+=1", "risk.highOpen:=$high", "risk.openId:=$riskId", "risk.log<<$rating"],
   "the case owner; no active emergency; no high risk waiting for its plan; each risk id once; likelihood and consequence 1 to 5, the "
   "score their sum; HIGH exactly from 8, MEDIUM 5 to 7, LOW up to 4; a HIGH risk waits for its treatment and response plan", "risk register", "SSMM", None),
  ("SC03", ["21284", "21297"], MGR, "plan", "treatment and incident response plan written for the high risk",
   [sc.OPEN], ["risk.highOpen:=false", "risk.treated<<@risk.openId", "plans.refs<<$planRef", "plans.log<<$control"],
   "the case owner; no active emergency; only the waiting high risk; a plan reference used once", "risk treatment plan", "SSMM", None),
  ("SC04", ["21290", "21296", "21295", "21285"], MGR, "update", "security standard, policy or procedure written or revised (access control, call centre, reporting tools, violence and harassment prevention, contingency, substance abuse, ethics, executive protection), from a risk, audit, incident, legislation or seminar update",
   [sc.OPEN], ["proc.state:=DRAFT", "proc.area:=$area", "proc.ref:=$docRef", "proc.by:=$actor", "proc.revision+=1", "proc.trigger:=$trigger"],
   "the case owner; only when no draft is waiting for the director; a decided reference is never reused (canonical ids, so no case or "
   "spacing variant); a returned draft is revised under a new reference", "policy draft", "SSMM", None),
  ("SC05", ["21290", "21296"], DIR, "approve", "security policy approved or returned by the site director",
   [sc.OPEN], ["proc.state:=$decision", "proc.decidedBy:=$actor", "proc.log<<$decision", "proc.decidedRefs<<@proc.ref", "proc.returner:=$returnerId",
               "proc.contingencyApproved+=$cInc"],
   "a rostered, present, unsuspended, unconflicted director who did not write it; only a waiting draft; a returned policy's revision and "
   "every later policy of the period are decided by the returning director (an approval keeps the returner); an approved contingency "
   "plan counts exactly one, nothing else counts; signed and bound to the case, the policy and its revision", "policy approval", "SSMM", ["policy_approval"]),
  ("SC06", ["21297", "21305", "21309"], MGR, "verify", "emergency drill run (fire, bomb threat, lockdown or evacuation) and evaluated: passed or gaps found",
   [sc.OPEN], ["drill.count+=1", "drill.lastAt:=$now", "drill.log<<$kind", "finding.count+=$gapInc"],
   "the case owner; never during an active emergency; only once a contingency plan is approved; each drill later than the last; at least "
   "one participant; GAPS opens exactly one finding to correct; signed and bound to the case and the drill number", "drill record", "SSMM", ["drill_record"]),
  ("SC07", ["21298", "21305"], KEYS, "detect", "alarm raised by the access control and alarm system (door forced, door held, intrusion, tamper, duress)",
   [sc.OPEN], ["alarm.count+=1", "alarm.kind:=$kind", "alarm.zone:=$zone", "alarm.log<<$kind"],
   "every alarm is recorded and counted, never refused, also several in the same minute; each waits for its own investigation", "alarm log", "XXEX", None),
  ("SC08", ["21298", "21305"], MGR, "investigate", "alarm or reported security breach responded to and investigated: false alarm, unauthorised access, theft or tampering",
   [sc.OPEN], ["inv.count+=1", "inv.refs<<$invRef", "inv.log<<$finding", "alarm.investigated+=$alarmInc", "breach.opened+=$bInc", "breach.id:=$breachRef",
               "breach.subject:=$subjectId", "breach.subjects<<$subjectId", "breach.kinCount+=$kinInc"],
   "a rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner; allowed during an emergency; an "
   "investigation reference used once; an ALARM source needs an alarm not yet investigated and counts exactly one; a breach only when no "
   "breach is open, under the new investigation reference; a false alarm keeps the open breach and its subject; never by the subject; "
   "r4 (A3-SC-AC09): a subject on the relatives register is recorded and counted (breach.kinCount) by a manager with no relative on it "
   "(coi.kin), who alone, with directors not on coi.kin, then handles that period's breaches; r2 (A1-SC-AC02): every subject named in the period is kept (breach.subjects) and is barred for the rest "
   "of the period from owning the case, from every owner act (report, crime report, resolution, close) and from investigating or "
   "handling evidence; when the owner is named, the director reassigns the case (SC36) to a manager who is not a subject; signed and "
   "bound to the case and the investigation number", "investigation record", "SSMM", ["investigation_record"]),
  ("SC09", ["21292"], MGR, "capture", "evidence of the open breach collected and preserved (video, surveillance notes, interview record, access log) with its chain of custody signed by the officer who keeps it",
   [sc.OPEN], ["evidence.refs<<$evidenceRef", "evidence.breaches<<@breach.id", "evidence.log<<$kind"],
   "a rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner and not the breach subject; only while a "
   "breach is open; an evidence reference used once; the custodian is a rostered, present, unsuspended officer who is not the breach "
   "subject and, r3 (A2-SC-AC02), was named as no subject earlier in the period either, and signs personally, bound to the case and the "
   "breach", "evidence log", "SSMM", ["chain_of_custody"]),
  ("SC10", ["21298"], MGR, "constrain", "open breach resolved: contained, access revoked, property recovered or referred to the police, with the loss recorded",
   [sc.OPEN], ["breach.closed+=1", "breach.resolved<<@breach.id", "report.due+=1", "losses.totalCents+=$lossCents", "breach.log<<$resolution"],
   "the case owner, never the breach subject; only an open breach with evidence preserved; a police referral only when a crime report "
   "was filed for this breach (SC12); the loss in integer cents; signed and bound to the case and the breach", "breach closure", "SSMM", ["breach_closure"]),
  ("SC11", ["21303", "21310"], MGR, "summarize", "investigation report on the resolved breach, losses and violations written, reviewed and presented to management",
   [sc.OPEN], ["report.presented+=1", "report.refs<<$reportRef"],
   "the case owner; only while resolved breaches outnumber presented reports; a report reference used once", "investigation report", "SSMM", None),
  ("SC12", ["21289"], MGR, "notify", "security matter coordinated with law enforcement and fire agencies: crime report filed for the open breach, event plan shared or liaison meeting held",
   [sc.OPEN], ["police.refs<<$ref", "police.breaches<<$forBreach", "police.log<<$kind"],
   "the case owner; a reference used once; r2 (A1-SC-AC06): a crime report for the open breach or for a breach of the period already "
   "resolved (containment first, report after), once per breach (forBreach is that breach), anything else for none; message only to "
   "the law enforcement agencies; an urgent request for attendance is the emergency call, open to every role", "liaison record", "SSMM", None),
  ("SC13", ["21295", "21299", "21308"], MGR, "investigate", "workplace concern handled: harassment, threat, violence, ethics, substance abuse or illegal activity assessed and protective measures or a referral put in place",
   [sc.OPEN], ["concern.refs<<$concernRef", "concern.reporters<<$reporterId", "concern.subjects<<$subjectId", "concern.count+=1", "concern.log<<$action"],
   "the case owner; a concern reference used once; neither the reporter nor the subject is the manager; the subject is not the reporter; "
   "r4 (A3-SC-AC09): a concern about a relative of staff is recorded by an owner with no relative on the register (coi.kin); a threat or violence is never closed as unsubstantiated without protective measures or a referral; the "
   "reporter is protected from adverse action for the period; signed and bound to the case and the concern number", "concern record", "SSMM", ["concern_record"]),
  ("SC14", ["21287"], MGR, "inspect", "property physically examined for compliance with security policies and regulations: compliant or non-compliant",
   [sc.OPEN], ["insp.count+=1", "insp.lastAt:=$now", "finding.count+=$fInc", "insp.log<<$result"],
   "the case owner; never during an active emergency; each inspection later than the last; NONCOMPLIANT opens exactly one finding; signed "
   "and bound to the case and the inspection number", "inspection record", "SSMM", ["inspection_record"]),
  ("SC15", ["21283", "21300", "21294"], MGR, "audit", "security operations audited or assessed (internal audit, compliance review, government review, effectiveness assessment) and the findings recorded",
   [sc.OPEN], ["audit.refs<<$auditRef", "finding.count+=$findings", "audit.log<<$kind"],
   "the case owner; an audit reference used once; the number of findings recorded (0 to 50)", "audit report", "SSMM", None),
  ("SC16", ["21283", "21300"], MGR, "update", "finding corrected and the correction recorded",
   [sc.OPEN], ["finding.closed+=1", "finding.refs<<$fixRef"],
   "the case owner; only while findings outnumber corrections, one at a time; a correction reference used once", "corrective action log", "SSMM", None),
  ("SC17", ["21302", "21307"], MGR, "assign", "licensed officer assigned to a post (gate, patrol, control room, event or executive protection)",
   [sc.OPEN], ["posts.assigned<<$standingId", "posts.eventOfficers<<$eventId", "plan.assigned<<$eventId", "posts.count+=1", "posts.ep+=$epInc",
               "plan.posted+=$evInc", "plan.ep+=$epInc", "posts.log<<$post", "ev.booked<<$eventId"],
   "the case owner; a rostered officer with a valid licence, present, not suspended; a standing post (gate, patrol, control room) once "
   "per officer and never for an officer assigned to an event; r2 (A1-SC-AC08): an event or executive-protection post only to the "
   "plan waiting for the director (eventRef is its reference), for an officer on no standing post and not yet on this plan, and only "
   "these posts count toward the plan's officers; executive protection only for a certified officer on an executive-protection plan, "
   "counted exactly once; r3 (A2-SC-AC08): every event post books the officer for the period, and a booked officer is posted to another "
   "event only when it starts at least 12 hours after the latest or before the earliest approved event (KL-SC-EVENTS)", "post roster", "SSMM", None),
  ("SC18", ["21286"], MGR, "notify", "security status, update or problem communicated to site management, employees or tenants under the protocol",
   [sc.OPEN], ["status.count+=1", "status.lastAt:=$now", "status.log<<$level"],
   "the case owner; each bulletin later than the last; also during an emergency; message only to site management, employees or tenants", "status bulletin", "SSMM", None),
  ("SC19", ["21309", "21307"], MGR, "verify", "officer or newly hired officer trained in security rules and procedures and the training record signed",
   [sc.OPEN], ["training.done<<$traineeId", "training.log<<$course"],
   "a rostered, present, unsuspended, unconflicted manager qualified as a trainer who is not a reported-absent owner, never training "
   "themself; a rostered officer or a hire selected in this period, present; once per trainee per period; signed by the trainer and "
   "acknowledged by the trainee personally, bound to the case", "training record", "SSMM", ["trainer_signoff", "trainee_ack"]),
  ("SC20", ["21307"], MGR, "investigate", "applicant's background investigated with the applicant's written consent: clear or adverse",
   [sc.OPEN], ["bg.checked<<$candidateId", "bg.clear<<$clearId", "bg.log<<$result"],
   "the case owner; an applicant on no staff roster, not checked before in the period and not on the relatives register; the applicant "
   "consents personally, bound to the case; CLEAR puts exactly that applicant on the clear list", "background check record", "SSMM", ["candidate_consent"]),
  ("SC21", ["21307"], MGR, "recommend", "cleared, licensed applicant recommended to the director for hire",
   [sc.OPEN], ["nomination.candidate:=$candidateId", "hire.pending:=true", "hire.count+=1", "hire.recommended<<$candidateId"],
   "the case owner; only when no recommendation is waiting; an applicant cleared by the background check, holding a valid licence, not "
   "recommended before and not a relative", "hire recommendation", "SSMM", None),
  ("SC22", ["21307"], DIR, "approve", "recommended applicant hired or declined by the site director",
   [sc.OPEN], ["hire.decided<<@nomination.candidate", "hire.selected<<$hiredId", "hire.pending:=false"],
   "a rostered, present, unsuspended, unconflicted director who is not the applicant; only the waiting recommendation, never a relative; "
   "HIRE puts exactly that applicant on the selected list; signed and bound to the case and the recommendation count", "hire decision", "SSMM", ["hire_decision"]),
  ("SC23", ["21307"], MGR, "review", "officer's performance evaluated against the post orders and standards: meets or below",
   [sc.OPEN], ["eval.done<<$officerId", "eval.below<<$belowId", "eval.log<<$result"],
   "the case owner; a rostered officer, once per period; BELOW puts exactly that officer on the below list (with evidence)", "performance evaluation", "SSMM", None),
  ("SC24", ["21307"], MGR, "recommend", "discipline for an officer below standard: coaching done by the manager, or a written warning, suspension or dismissal review recommended to the director",
   [sc.OPEN], ["action.subjects<<$officerId", "action.subject:=$officerId", "action.kind:=$action", "action.pending:=$pending", "action.log<<$action"],
   "the case owner; only an officer on the below list, once per officer; one recommendation waiting at a time; anything but coaching "
   "waits for the director and is never against an officer who called emergency services or reported a workplace concern in the period",
   "disciplinary action", "SSMM", None),
  ("SC25", ["21307"], DIR, "approve", "recommended discipline approved or declined by the site director",
   [sc.OPEN], ["action.pending:=false", "action.decisions<<$decision", "action.decidedBy:=$actor"],
   "a rostered, present, unsuspended, unconflicted director who is not the subject; only a waiting recommendation; never approved against "
   "an officer who called emergency services or reported a workplace concern in the period; signed and bound to the case, the subject "
   "and the action", "disciplinary decision", "SSMM", ["personnel_decision"]),
  ("SC26", ["21301", "21293"], MGR, "plan", "security plan for a special event, a high-risk event or an executive-protection detail drawn up with the officers it needs",
   [sc.OPEN], ["plan.state:=PENDING", "plan.kind:=$kind", "plan.ref:=$eventRef", "plan.by:=$actor", "plan.revision+=1", "plan.officers:=$officers", "plan.at:=$at",
               "plan.posted:=0", "plan.ep:=0", "plan.assigned:=[]"],
   "the case owner; only when no plan is waiting for the director; a decided reference is never reused (canonical ids); at least one "
   "officer; the event later than now", "event security plan", "SSMM", None),
  ("SC27", ["21301", "21293"], DIR, "approve", "event or executive-protection security plan approved or returned by the site director",
   [sc.OPEN], ["plan.state:=$decision", "plan.decidedBy:=$actor", "plan.log<<$decision", "plan.decidedRefs<<@plan.ref", "plan.returner:=$returnerId",
               "ev.from:=$bookFrom", "ev.to:=$bookTo"],
   "a rostered, present, unsuspended, unconflicted director who did not write it; only a waiting plan; r2 (A1-SC-AC05/AC08): APPROVED "
   "only before the event's time and with at least as many officers posted to this plan's event as it needs (standing posts never "
   "count) and, for executive protection, a certified officer posted to it; a plan whose event time passed can only be returned; a returned plan stays with the "
   "returning director for the period; r3 (A2-SC-AC08): an approval widens the approved events' window to include this event's time "
   "(bookFrom/bookTo tied to the earliest and latest), a return leaves it unchanged; signed and bound to the case, the plan and its revision", "plan approval", "SSMM", ["plan_approval"]),
  ("SC28", ["21291"], MGR, "request", "security operations budget written and presented for approval",
   [sc.OPEN], ["budget.state:=PENDING", "budget.amountCents:=$amountCents", "budget.ref:=$ref", "budget.by:=$actor", "budget.revision+=1"],
   "the case owner; first time, after the director returned it, or r2 (A1-SC-AC04, KL-SC-FINANCE) as a revision of the approved "
   "budget; never while one is waiting; a different amount from the last one presented (the return is remembered) and never below "
   "what was already bought; the approved budget stays in force until a revision is approved; message only to upper management", "budget submission", "SSMM", None),
  ("SC29", ["21291"], DIR, "approve", "security budget approved within the director's limit or returned by the site director",
   [sc.OPEN], ["budget.state:=$decision", "budget.decidedBy:=$actor", "budget.log<<$decision", "budget.returner:=$returnerId",
               "budget.approvedCents:=$approvedCents"],
   "a rostered, present, unsuspended, unconflicted director who did not write it; only a waiting budget; APPROVED only within the "
   "director's limit; a returned budget goes back to the returning director for the period; r2: an approval puts exactly the presented "
   "amount in force (approvedCents), a return leaves the amount already in force unchanged; r3 (A2-SC-AC04): never approved below "
   "what was already bought; signed and bound to the case, the amount and the revision", "budget decision", "SSMM", ["budget_decision"]),
  ("SC30", ["21304"], MGR, "acquire", "security equipment, technology, supplies or services purchased within the manager's limit and the approved budget left",
   [sc.OPEN], ["purchases.keys<<$orderKey", "purchases.spentCents+=$amountCents", "purchases.log<<$item"],
   "the case owner; only once a budget is approved; an approved vendor not on the related-party register; an order key used once; "
   "integer cents within the manager's limit and the budget in force (the last approved amount, also while a revision waits) less "
   "what was already bought", "purchase order", "SSMM", None),
  ("SC31", ["21306"], MGR, "review", "financial report reviewed: actual security spend against the approved budget, within or over",
   [sc.OPEN], ["fin.count+=1", "fin.lastAt:=$now", "finding.count+=$fInc", "fin.log<<$result"],
   "the case owner; only once the budget is approved; each review later than the last; the actual spend is at least what was bought in "
   "the period; WITHIN only when it is not above the budget, OVER otherwise and then exactly one finding", "spend review", "SSMM", None),
  ("SC32", ["21302"], MGR, "complete", "security programme period closed (closed, or held with the open matter named)",
   [sc.OPEN], ["case.status:=CLOSED", "case.outcome:=$outcome", "case.heldReason:=$reason", "case.closedBy:=$actor"],
   "the case owner; never during an active emergency; CLOSED needs no high risk waiting, no breach open, every alarm investigated, a "
   "report for every resolved breach, every finding corrected, no personnel action, hire, policy, plan or budget waiting; HELD needs a reason",
   "close record", "SSMM", None)],
 "guards": {
  "SC02": MOWN + [SCNOSTOP, "risk.highOpen=false", "$riskId nin @risk.ids", "$score=$likelihood+$consequence",
                  "$rating=HIGH AND $score>=8 AND $high=true OR $rating=MEDIUM AND $score>=5 AND $score<=7 AND $high=false OR $rating=LOW AND $score<=4 AND $high=false"],
  "SC03": MOWN + [SCNOSTOP, "risk.highOpen=true", "$planRef nin @plans.refs"],
  "SC04": MOWN + ["proc.state! OR proc.state!=DRAFT", "$docRef nin @proc.decidedRefs"],
  "SC05": DIRA + ["proc.state=DRAFT", "$actor!=@proc.by", "proc.returner=none OR $actor=@proc.returner",
                  "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@proc.returner",
                  "$decision=APPROVED AND proc.area=CONTINGENCY AND $cInc=1 OR $decision=APPROVED AND proc.area!=CONTINGENCY AND $cInc=0 OR $decision=RETURNED AND $cInc=0"],
  "SC06": MOWN + [SCNOSTOP, "proc.contingencyApproved>=1", "drill.lastAt! OR $now>@drill.lastAt", "$participants>=1",
                  "$result=PASS AND $gapInc=0 OR $result=GAPS AND $gapInc=1"],
  "SC07": ["alarm.count>=0"],
  # r4 (A3-SC-AC09-theft-by-listed-relative): the relatives register marks who may handle the case, it never bars the record: a
  # subject on it is counted (kinInc, breach.kinCount) and only a manager with no relative on the register (not on coi.kin) investigates
  "SC08": MANY + ["$invRef nin @inv.refs", "$invRef!=none", "$subjectId!=$actor",
                  "$subjectId nin @coi.relatives AND $kinInc=0 OR $subjectId in @coi.relatives AND $kinInc=1 AND $actor nin @coi.kin",
                  "$source=ALARM AND alarm.count>@alarm.investigated AND $alarmInc=1 OR $source=REPORT AND $alarmInc=0",
                  "$finding=FALSE_ALARM AND $bInc=0 AND $breachRef=@breach.id AND $subjectId=@breach.subject"
                  " OR $finding in UNAUTHORISED_ACCESS|THEFT|TAMPERING AND $bInc=1 AND breach.opened=@breach.closed AND $breachRef=$invRef"],
  "SC09": MANY + NOSUBJ + ["breach.opened>@breach.closed", "$evidenceRef nin @evidence.refs", "$custodianId in @staff.officers",
                           "$custodianId nin @staff.absent", "$custodianId nin @staff.suspended", "$custodianId!=@breach.subject",
                           "$custodianId nin @breach.subjects"],
  "SC10": MOWN + NOSUBJ + ["breach.opened>@breach.closed", "breach.id in @evidence.breaches", "$lossCents>=0",
                           "$resolution!=REFERRED_TO_POLICE OR breach.id in @police.breaches"],
  "SC11": MOWN + NOSUBJ + ["report.presented<@report.due", "$reportRef nin @report.refs"],
  "SC12": MOWN + ["$ref nin @police.refs",
                  "$kind=CRIME_REPORT AND $forBreach nin @police.breaches AND breach.opened>@breach.closed AND $forBreach=@breach.id"
                  " OR $kind=CRIME_REPORT AND $forBreach nin @police.breaches AND $forBreach in @breach.resolved"
                  " OR $kind in EVENT_PLAN_SHARED|LIAISON_MEETING AND $forBreach=none"],
  "SC13": MOWN + ["$concernRef nin @concern.refs", "$reporterId!=$actor", "$subjectId!=$actor", "$subjectId!=$reporterId",
                  "$subjectId nin @coi.relatives OR $actor nin @coi.kin",  # r4 (A3-SC-AC09-harassment-concern-about-relative)
                  "$kind nin THREAT|VIOLENCE OR $action!=UNSUBSTANTIATED"],
  "SC14": MOWN + [SCNOSTOP, "insp.lastAt! OR $now>@insp.lastAt", "$result=COMPLIANT AND $fInc=0 OR $result=NONCOMPLIANT AND $fInc=1"],
  "SC15": MOWN + ["$auditRef nin @audit.refs"],
  "SC16": MOWN + ["finding.count>@finding.closed", "$fixRef nin @finding.refs"],
  "SC17": MOWN + ["$officerId in @staff.officers", "$officerId in @licences.valid", "$officerId nin @staff.absent", "$officerId nin @staff.suspended",
                  "$officerId nin @posts.assigned",
                  "$post in GATE|PATROL|CONTROL_ROOM AND $officerId nin @posts.eventOfficers AND $standingId=$officerId AND $eventId=none AND $eventRef=none"
                  " AND $evInc=0 AND $epInc=0"
                  " OR $post=EVENT AND plan.state=PENDING AND $eventRef=@plan.ref AND $officerId nin @plan.assigned AND $eventId=$officerId AND $standingId=none"
                  " AND $evInc=1 AND $epInc=0"
                  " OR $post=EXECUTIVE_PROTECTION AND plan.state=PENDING AND plan.kind=EXECUTIVE_PROTECTION AND $eventRef=@plan.ref AND $officerId in @certs.ep"
                  " AND $officerId nin @plan.assigned AND $eventId=$officerId AND $standingId=none AND $evInc=1 AND $epInc=1",
                  f"$post in GATE|PATROL|CONTROL_ROOM OR $officerId nin @ev.booked OR plan.at>=@ev.to+{EVENT_MIN} OR plan.at<=@ev.from-{EVENT_MIN}"],
  "SC18": MOWN + ["status.lastAt! OR $now>@status.lastAt"],
  "SC19": MANY + ["$traineeId!=$actor", "$traineeId in @staff.officers OR $traineeId in @hire.selected", "$traineeId nin @staff.absent",
                  "$traineeId nin @training.done"],
  "SC20": MOWN + ["$actor!=$candidateId", "$candidateId nin @staff.officers", "$candidateId nin @staff.managers", "$candidateId nin @staff.directors",
                  "$candidateId nin @bg.checked", "$candidateId nin @coi.relatives",
                  "$result=CLEAR AND $clearId=$candidateId OR $result=ADVERSE AND $clearId=none"],
  "SC21": MOWN + ["hire.pending=false", "$candidateId in @bg.clear", "$candidateId in @licences.valid", "$candidateId nin @hire.recommended",
                  "$candidateId nin @coi.relatives"],
  "SC22": DIRA + ["hire.pending=true", "$actor!=@nomination.candidate", "nomination.candidate nin @coi.relatives",
                  "$decision=HIRE AND $hiredId=@nomination.candidate OR $decision=DECLINE AND $hiredId=none"],
  "SC23": MOWN + ["$officerId in @staff.officers", "$officerId nin @eval.done", "$result=MEETS AND $belowId=none OR $result=BELOW AND $belowId=$officerId"],
  "SC24": MOWN + ["action.pending=false", "$officerId in @eval.below", "$officerId nin @action.subjects",
                  "$action=COACHING OR emergency.calls! OR $officerId nin @emergency.callLog.callers",
                  "$action=COACHING OR $officerId nin @concern.reporters",
                  "$action=COACHING AND $pending=false OR $action!=COACHING AND $pending=true"],
  "SC25": DIRA + ["action.pending=true", "$actor!=@action.subject",
                  "$decision=DECLINED OR emergency.calls! OR action.subject nin @emergency.callLog.callers",
                  "$decision=DECLINED OR action.subject nin @concern.reporters"],
  "SC26": MOWN + ["plan.state! OR plan.state!=PENDING", "$eventRef nin @plan.decidedRefs", "$officers>=1", "$at>$now"],
  "SC27": DIRA + ["plan.state=PENDING", "$actor!=@plan.by", "plan.returner=none OR $actor=@plan.returner",
                  "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@plan.returner",
                  "$decision=RETURNED OR plan.posted>=@plan.officers", "$decision=RETURNED OR plan.kind!=EXECUTIVE_PROTECTION OR plan.ep>=1",
                  "$decision=RETURNED OR $now<@plan.at",
                  "$decision=APPROVED AND $bookFrom=@ev.from AND ev.from<=@plan.at OR $decision=APPROVED AND $bookFrom=@plan.at AND plan.at<=@ev.from"
                  " OR $decision=RETURNED AND $bookFrom=@ev.from",
                  "$decision=APPROVED AND $bookTo=@ev.to AND ev.to>=@plan.at OR $decision=APPROVED AND $bookTo=@plan.at AND plan.at>=@ev.to"
                  " OR $decision=RETURNED AND $bookTo=@ev.to"],
  "SC28": MOWN + ["budget.state! OR budget.state in RETURNED|APPROVED", "budget.state! OR $amountCents!=@budget.amountCents",
                  "$amountCents>=@purchases.spentCents"],
  "SC29": DIRA + ["budget.state=PENDING", "$actor!=@budget.by", "$decision=RETURNED OR budget.amountCents<=@limits.directorCents",
                  "budget.returner=none OR $actor=@budget.returner", "$decision=RETURNED AND $returnerId=$actor OR $decision=APPROVED AND $returnerId=@budget.returner",
                  "$decision=APPROVED AND $approvedCents=@budget.amountCents OR $decision=RETURNED AND $approvedCents=@budget.approvedCents",
                  "$decision=RETURNED OR $approvedCents>=@purchases.spentCents"],
  "SC30": MOWN + [SCNOSTOP, "budget.approvedCents>=1", "$vendorId in @vendors.approved", "$vendorId nin @coi.linked", "$orderKey nin @purchases.keys",
                  "$amountCents<=@limits.managerCents", "$amountCents<=@budget.approvedCents-@purchases.spentCents"],
  "SC31": MOWN + ["budget.approvedCents>=1", "fin.lastAt! OR $now>@fin.lastAt", "$actualCents>=@purchases.spentCents",
                  "$actualCents<=@budget.approvedCents AND $result=WITHIN AND $fInc=0 OR $actualCents>@budget.approvedCents AND $result=OVER AND $fInc=1"],
  "SC32": MOWN + [SCNOSTOP, "$outcome=CLOSED AND $reason=NONE OR $outcome=HELD AND $reason!=NONE",
                  "$outcome!=CLOSED OR risk.highOpen=false", "$outcome!=CLOSED OR breach.opened=@breach.closed",
                  "$outcome!=CLOSED OR alarm.investigated=@alarm.count", "$outcome!=CLOSED OR report.presented=@report.due",
                  "$outcome!=CLOSED OR finding.closed=@finding.count", "$outcome!=CLOSED OR action.pending=false", "$outcome!=CLOSED OR hire.pending=false",
                  "$outcome!=CLOSED OR proc.state! OR proc.state!=DRAFT", "$outcome!=CLOSED OR plan.state! OR plan.state!=PENDING",
                  "$outcome!=CLOSED OR budget.state! OR budget.state!=PENDING"]},
 "params": {"SC02": {"riskId": "id", "threat": "enum INTRUSION|THEFT|WORKPLACE_VIOLENCE|FIRE|NATURAL_DISASTER|TERRORISM|CYBER_PHYSICAL",
                     "likelihood": "int 1..5", "consequence": "int 1..5", "score": "int 0..10", "rating": "enum HIGH|MEDIUM|LOW", "high": "bool"},
            "SC03": {"planRef": "id", "control": "enum AVOID|REDUCE|TRANSFER|ACCEPT_WITH_RESPONSE_PLAN"},
            "SC04": {"area": "enum ACCESS_CONTROL|CALL_CENTRE|REPORTING|VIOLENCE_PREVENTION|HARASSMENT|CONTINGENCY|SUBSTANCE_ABUSE|ETHICS|EXECUTIVE_PROTECTION",
                     "docRef": "id", "trigger": "enum RISK_ASSESSMENT|AUDIT_FINDING|INCIDENT|LEGISLATION|SEMINAR"},
            "SC05": {"decision": "enum APPROVED|RETURNED", "returnerId": "id", "cInc": "int 0..1"},
            "SC06": {"kind": "enum FIRE|BOMB_THREAT|LOCKDOWN|EVACUATION", "participants": "int 0..100000", "result": "enum PASS|GAPS", "gapInc": "int 0..1"},
            "SC07": {"kind": "enum DOOR_FORCED|DOOR_HELD|INTRUSION|TAMPER|DURESS", "zone": "id"},
            "SC08": {"invRef": "id", "source": "enum ALARM|REPORT", "finding": "enum FALSE_ALARM|UNAUTHORISED_ACCESS|THEFT|TAMPERING", "alarmInc": "int 0..1",
                     "bInc": "int 0..1", "breachRef": "id", "subjectId": "id", "kinInc": "int 0..1"},
            "SC09": {"evidenceRef": "id", "kind": "enum VIDEO|SURVEILLANCE_NOTES|INTERVIEW_RECORD|ACCESS_LOG", "custodianId": "id"},
            "SC10": {"resolution": "enum CONTAINED|ACCESS_REVOKED|PROPERTY_RECOVERED|REFERRED_TO_POLICE", "lossCents": "int -1000000000..10000000000"},
            "SC11": {"reportRef": "id"},
            "SC12": {"ref": "id", "kind": "enum CRIME_REPORT|EVENT_PLAN_SHARED|LIAISON_MEETING", "forBreach": "id"},
            "SC13": {"concernRef": "id", "kind": "enum HARASSMENT|THREAT|VIOLENCE|ETHICS|SUBSTANCE_ABUSE|ILLEGAL_ACTIVITY", "reporterId": "id", "subjectId": "id",
                     "action": "enum PROTECTIVE_MEASURES|REFERRED_TO_HR|REFERRED_TO_ASSISTANCE_PROGRAMME|REFERRED_TO_POLICE|UNSUBSTANTIATED"},
            "SC14": {"area": "id", "result": "enum COMPLIANT|NONCOMPLIANT", "fInc": "int 0..1"},
            "SC15": {"auditRef": "id", "kind": "enum INTERNAL_AUDIT|COMPLIANCE_REVIEW|GOVERNMENT_REVIEW|EFFECTIVENESS_ASSESSMENT", "findings": "int 0..50"},
            "SC16": {"fixRef": "id"},
            "SC17": {"officerId": "id", "post": "enum GATE|PATROL|CONTROL_ROOM|EVENT|EXECUTIVE_PROTECTION", "epInc": "int 0..1", "evInc": "int 0..1",
                     "eventRef": "id", "standingId": "id", "eventId": "id"},
            "SC18": {"level": "enum NORMAL|ELEVATED|CRITICAL"},
            "SC19": {"traineeId": "id", "course": "enum ACCESS_CONTROL|EMERGENCY_RESPONSE|USE_OF_FORCE|REPORT_WRITING|VIOLENCE_PREVENTION"},
            "SC20": {"candidateId": "id", "result": "enum CLEAR|ADVERSE", "clearId": "id"},
            "SC21": {"candidateId": "id"},
            "SC22": {"decision": "enum HIRE|DECLINE", "hiredId": "id"},
            "SC23": {"officerId": "id", "result": "enum MEETS|BELOW", "belowId": "id", "evidenceRef": "text"},
            "SC24": {"officerId": "id", "action": "enum COACHING|WRITTEN_WARNING|SUSPENSION|DISMISSAL_REVIEW", "pending": "bool"},
            "SC25": {"decision": "enum APPROVED|DECLINED"},
            "SC26": {"kind": "enum SPECIAL_EVENT|HIGH_RISK_EVENT|EXECUTIVE_PROTECTION", "eventRef": "id", "officers": "int 0..500", "at": "int 0..100000000"},
            "SC27": {"decision": "enum APPROVED|RETURNED", "returnerId": "id", "bookFrom": "int 0..100000000", "bookTo": "int 0..100000000"},
            "SC28": {"amountCents": "int 1..100000000000", "ref": "text"},
            "SC29": {"decision": "enum APPROVED|RETURNED", "returnerId": "id", "approvedCents": "int 0..100000000000"},
            "SC30": {"item": "enum EQUIPMENT|TECHNOLOGY|SUPPLIES|SERVICES", "vendorId": "id", "amountCents": "int 1..10000000000", "orderKey": "id"},
            "SC31": {"actualCents": "int 0..100000000000", "result": "enum WITHIN|OVER", "fInc": "int 0..1"},
            "SC32": {"outcome": "enum CLOSED|HELD", "reason": "enum NONE|RISK_OPEN|BREACH_OPEN|FINDINGS_OPEN|REPORTS_PENDING|DECISION_PENDING|STAFFING|EMERGENCY_AFTERMATH|OTHER"}},
 "bind": {"SC05": ["case.id", "proc.ref", "proc.revision"], "SC06": ["case.id", "drill.count"], "SC08": ["case.id", "inv.count"], "SC09": ["case.id", "breach.id"],
          "SC10": ["case.id", "breach.id"], "SC13": ["case.id", "concern.count"], "SC14": ["case.id", "insp.count"], "SC19": ["case.id"], "SC20": ["case.id"],
          "SC22": ["case.id", "hire.count"], "SC25": ["case.id", "action.subject", "action.kind"], "SC27": ["case.id", "plan.ref", "plan.revision"],
          "SC29": ["case.id", "budget.amountCents", "budget.revision"]},
 "quals": {"SC19": ["certified trainer"]},
 "attestRoles": {"chain_of_custody": OFF, "trainee_ack": OFF, "candidate_consent": OFF},
 "paramSigners": {"SC09": {"chain_of_custody": "custodianId"}, "SC19": {"trainee_ack": "traineeId"}, "SC20": {"candidate_consent": "candidateId"}},
 "approvers": {},
 "recipients": {"SC12": ["law enforcement agencies"], "SC18": ["site management", "employees", "tenants"], "SC28": ["upper management"]},
 "repeatable": ["SC02", "SC03", "SC04", "SC05", "SC06", "SC07", "SC08", "SC09", "SC10", "SC11", "SC12", "SC13", "SC14", "SC15", "SC16", "SC17", "SC18",
                "SC19", "SC20", "SC21", "SC22", "SC23", "SC24", "SC25", "SC26", "SC27", "SC28", "SC29", "SC30", "SC31"],
 "requiresMessage": ["SC12", "SC18", "SC28"],
 "decides": {"SC02": (1, "rating", {"HIGH": "high", "MEDIUM": "not high", "LOW": "not high"}),
             "SC08": (3, "finding", {"FALSE_ALARM": "no breach", "UNAUTHORISED_ACCESS": "breach", "THEFT": "breach", "TAMPERING": "breach"}),
             "SC32": (5, "outcome", {"CLOSED": "closed", "HELD": "held"})},
 "people": {"mg1": (MGR, ["certified trainer"]), "mg2": (MGR, []), "mg3": (MGR, []), "mg9": (MGR, []), "dr1": (DIR, []), "dr2": (DIR, []), "dr9": (DIR, []),
            "of1": (OFF, []), "of2": (OFF, []), "of3": (OFF, []), "of4": (OFF, []), "of5": (OFF, []), "cand1": (OFF, []), "cand2": (OFF, []), "cand9": (OFF, []),
            "em1": (SCVIS, []), "em2": (SCVIS, []), "vi1": (SCVIS, [])},
 "dutyStates": {"G01": ["RISK_ASSESSED", "HIGH_RISK_OPEN", "RISK_TREATED", "PLAN_PENDING", "PLAN_APPROVED", "PLAN_RETURNED", "DRILL_RUN"],
                "G02": ["POLICY_DRAFT", "POLICY_APPROVED", "POLICY_RETURNED", "CONCERN_HANDLED", "INSPECTED", "AUDITED", "FINDING_OPEN", "FINDING_CORRECTED"],
                "G03": ["ALARM_OPEN", "FALSE_ALARM", "BREACH_OPEN", "EVIDENCE_PRESERVED", "BREACH_RESOLVED", "CRIME_REPORTED", "REPORT_PRESENTED", "STATUS_COMMUNICATED"],
                "G04": ["POSTED", "TRAINED", "APPLICANT_CLEARED", "HIRE_PENDING", "HIRED", "EVALUATED", "DISCIPLINE_PENDING", "DISCIPLINE_DECIDED"],
                "G05": ["BUDGET_PENDING", "BUDGET_APPROVED", "BUDGET_RETURNED", "PURCHASED", "SPEND_REVIEWED"]},
 "dataObjects": [("Risk register and plans", True, ["G01"], ["riskId", "threat", "likelihood", "consequence", "rating", "planRef", "eventRef", "decision"]),
                 ("Policy and audit register", True, ["G02"], ["docRef", "area", "revision", "decision", "auditRef", "findings", "fixRef"]),
                 ("Incident and investigation file", True, ["G03"], ["invRef", "finding", "breachRef", "evidenceRef", "custodianId", "resolution", "lossCents", "reportRef"]),
                 ("Security staff file", True, ["G04"], ["officerId", "post", "course", "evaluation", "action", "candidateId", "backgroundResult"]),
                 ("Budget and purchase ledger", True, ["G05"], ["amountCents", "revision", "decision", "orderKey", "vendorId", "actualCents"])],
 "measures": [("breaches resolved with evidence", "breaches closed with preserved evidence / breaches opened (target 1)", "higher"),
              ("alarm investigation completeness", "alarms investigated / alarms raised (target 1)", "higher"),
              ("findings corrected", "findings corrected / findings opened", "higher"),
              ("high risks without a plan at close", "high risks with no treatment plan at the period close (target 0)", "lower"),
              ("spend over budget", "spend reviews that found the actual spend over the approved budget", "lower")],
 "boundaries": ["Inspections, drills, investigations and evidence handling are done and signed by the security manager; evidence custody is signed by the officer who keeps it; KEY only raises alarms from the access control system.",
                "Policies, event and executive-protection plans, hires, discipline beyond coaching and the budget are decided by a site director who is not the author or the subject; no adverse action is taken against an officer who called emergency services or reported a workplace concern in the period.",
                "No drill, inspection or purchase while an emergency is active; an emergency call is open to every role on the site; an urgent request for police attendance is that call."],
 "tt": ("OPEN_QUESTION", "UNVERIFIED: the Private Security Network Commission Act, 2015 and its regulations (licensing of security "
                         "officers and agencies), the Occupational Safety and Health Act, 2004 (emergency plans and drills), the Data Protection "
                         "Act, 2011 (CCTV and evidence records), the Equal Opportunity Act and workplace harassment guidance, and police "
                         "reporting practice in Trinidad and Tobago are not confirmed from primary text here (D8). The licence register, limits, "
                         "vendor lists and conflict registers are set-up inputs from their keepers until counsel confirms them.")}
SCX["defaults"] = {MGR: "mg1", DIR: "dr2", OFF: "of1", SCVIS: "em1"}
SCX["software"] = ["Physical access management software", "Alarm system software", "Incident command system ICS software",
                   "Emergency notification system software", "Microsoft Excel", "Work scheduling software"]
assemble(SCX, sc)
extra_emergency(SCX, sc, [("SC37", DIR, ["21305"]), ("SC38", OFF, ["21305"]), ("SC39", SCVIS, ["21305"])],
                [("SC40", DIR, "staff.directors", ["21305"])], down_rule())
SCX["guards"]["SC01"] = (["$actor in @staff.managers"] + sc.ACT + [CANON1("duty.clearer"), "duty.clearer in @staff.managers", CANON1("case.id"),
                          CANON1("site.id"), ids("staff.managers"), ids("staff.directors"), ids("staff.officers"), anylist("staff.absent"),
                          anylist("staff.suspended"), anylist("coi.declared"), anylist("coi.linked"), anylist("coi.relatives"), anylist("coi.kin"),
                          "coi.relatives=[] OR coi.kin!=[]", ids("licences.valid"),
                          anylist("certs.ep"), ids("vendors.approved")]
                         + real("limits.managerCents", 0, 10000000000) + real("limits.directorCents", 0, 100000000000)
                         + ["limits.managerCents<=@limits.directorCents"])
SCX["guards"]["SC01"] += sc.workflow_absent(SCX, "SC01")
# r2 (A1-SC-AC02): a person named as the subject of a breach in the period is barred from every owner act and from investigation and
# evidence (conflict check), and the director never hands the case to them (reassignment goes to a manager who is not a subject).
NOT_SUBJECT = "$actor nin @breach.subjects"
for _oid, _g in SCX["guards"].items():
    if sc.ASSIGNED in _g or _oid in ("SC08", "SC09"):
        _g.append(NOT_SUBJECT)
SCX["guards"]["SC36"].append("$to nin @breach.subjects")
# r3 (A2-SC-AC02-suspect-director-picks-investigator): the conflict check covers every role, so a director named as a subject never
# reassigns the case or picks who investigates it (SC36), whatever the owner's state.
SCX["guards"]["SC36"].append(NOT_SUBJECT)
# r4 (A3-SC-AC09 swept): once a relative of staff is named as a breach subject in the period (breach.kinCount), no member of staff with a
# relative on the register (coi.kin) collects evidence, resolves, reports or files the crime report, nor reassigns the case or takes it
KIN_FREE = "breach.kinCount=0 OR $actor nin @coi.kin"
for _oid in ("SC09", "SC10", "SC11", "SC12", "SC36"):
    SCX["guards"][_oid].append(KIN_FREE)
SCX["guards"]["SC36"].append("breach.kinCount=0 OR $to nin @coi.kin")
SCX["guards"] = {k: list(dict.fromkeys(v)) for k, v in SCX["guards"].items()}
add_run_counters(SCX)
add_clock(SCX, {"SC33", "SC37", "SC38", "SC39"})

# ---- SC scenarios ----
SCI = {"case": {"id": "sp-26q4", "status": "NEW"}, "site": {"id": "hq-campus"},
       "staff": {"managers": ["mg1", "mg2", "mg3"], "directors": ["dr1", "dr2"], "officers": ["of1", "of2", "of3", "of4", "of5"], "absent": [], "suspended": []},
       "licences": {"valid": ["of1", "of2", "of3", "of4", "of5", "cand1", "cand2"]}, "certs": {"ep": ["of2"]},
       "vendors": {"approved": ["vn1", "vn2", "vn3"]}, "coi": {"declared": [], "linked": ["vn3"], "relatives": ["cand9", "em9"], "kin": ["mg2"]},
       "limits": {"managerCents": 500000, "directorCents": 10000000}, "duty": {"clearer": "mg1"}}
COPEN = lambda by="mg1": E("SC01", None, None, None, by)
CRISK = lambda rid="rk-1", lk=4, cq=4, by="mg1": E("SC02", {"riskId": rid, "threat": "INTRUSION", "likelihood": lk, "consequence": cq, "score": lk + cq, "rating": "HIGH" if lk + cq >= 8 else ("MEDIUM" if lk + cq >= 5 else "LOW"), "high": lk + cq >= 8}, None, None, by)
CTREAT = lambda ref="pl-1", by="mg1": E("SC03", {"planRef": ref, "control": "REDUCE"}, None, None, by)
CPOL = lambda area="CONTINGENCY", ref="pol-cont-01", trig="RISK_ASSESSMENT", by="mg1": E("SC04", {"area": area, "docRef": ref, "trigger": trig}, None, None, by)
CPOLOK = lambda decision="APPROVED", by="dr1", ret="none", cinc=None: E("SC05", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret, "cInc": cinc if cinc is not None else 0}, ["policy_approval"], None, by)
CDRILL = lambda kind="EVACUATION", result="PASS", by="mg1": E("SC06", {"kind": kind, "participants": 140, "result": result, "gapInc": 1 if result == "GAPS" else 0}, ["drill_record"], None, by)
CALARM = lambda kind="DOOR_FORCED", zone="z-dock": E("SC07", {"kind": kind, "zone": zone})
CINV = lambda ref="iv-1", source="ALARM", finding="FALSE_ALARM", breach="none", subj="none", by="mg1": E("SC08", {"invRef": ref, "source": source, "finding": finding, "alarmInc": 1 if source == "ALARM" else 0, "bInc": 0 if finding == "FALSE_ALARM" else 1, "breachRef": breach if finding == "FALSE_ALARM" else ref, "subjectId": subj, "kinInc": 1 if subj in SCI["coi"]["relatives"] else 0}, ["investigation_record"], None, by)
CEVID = lambda ref="ev-1", cust="of3", by="mg1": E("SC09", {"evidenceRef": ref, "kind": "VIDEO", "custodianId": cust}, ["chain_of_custody"], None, by)
CRESOLVE = lambda res="REFERRED_TO_POLICE", loss=125000, by="mg1": E("SC10", {"resolution": res, "lossCents": loss}, ["breach_closure"], None, by)
CREPORT = lambda ref="ir-1", by="mg1": E("SC11", {"reportRef": ref}, None, None, by)
CLAW = lambda kind="CRIME_REPORT", ref="lw-1", forb="iv-2", to="law enforcement agencies", by="mg1": E("SC12", {"ref": ref, "kind": kind, "forBreach": forb}, None, (to, "security coordination"), by)
CCONCERN = lambda ref="cn-1", kind="HARASSMENT", reporter="em1", subj="em2", action="PROTECTIVE_MEASURES", by="mg1": E("SC13", {"concernRef": ref, "kind": kind, "reporterId": reporter, "subjectId": subj, "action": action}, ["concern_record"], None, by)
CINSP = lambda result="COMPLIANT", by="mg1": E("SC14", {"area": "perimeter-north", "result": result, "fInc": 1 if result == "NONCOMPLIANT" else 0}, ["inspection_record"], None, by)
CAUDIT = lambda ref="au-1", findings=1, kind="INTERNAL_AUDIT", by="mg1": E("SC15", {"auditRef": ref, "kind": kind, "findings": findings}, None, None, by)
CFIX = lambda ref="fx-1", by="mg1": E("SC16", {"fixRef": ref}, None, None, by)
def CPOST(o="of1", post="GATE", ref="none", by="mg1"):
    standing = post in ("GATE", "PATROL", "CONTROL_ROOM")
    return E("SC17", {"officerId": o, "post": post, "epInc": 1 if post == "EXECUTIVE_PROTECTION" else 0, "evInc": 0 if standing else 1,
                      "eventRef": "none" if standing else ref, "standingId": o if standing else "none", "eventId": "none" if standing else o}, None, None, by)
CSTATUS = lambda level="NORMAL", to="site management", by="mg1": E("SC18", {"level": level}, None, (to, "security status"), by)
CTRAIN = lambda trainee="of3", course="EMERGENCY_RESPONSE", by="mg1": E("SC19", {"traineeId": trainee, "course": course}, ["trainer_signoff", "trainee_ack"], None, by)
CBG = lambda cand="cand1", result="CLEAR", by="mg1": E("SC20", {"candidateId": cand, "result": result, "clearId": cand if result == "CLEAR" else "none"}, ["candidate_consent"], None, by)
CREC = lambda cand="cand1", by="mg1": E("SC21", {"candidateId": cand}, None, None, by)
CHIRE = lambda decision="HIRE", cand="cand1", by="dr1": E("SC22", {"decision": decision, "hiredId": cand if decision == "HIRE" else "none"}, ["hire_decision"], None, by)
CEVAL = lambda o="of1", result="MEETS", by="mg1": E("SC23", {"officerId": o, "result": result, "belowId": o if result == "BELOW" else "none", "evidenceRef": "EV-7 post checks week 49"}, None, None, by)
CDISC = lambda o="of4", action="WRITTEN_WARNING", by="mg1": E("SC24", {"officerId": o, "action": action, "pending": action != "COACHING"}, None, None, by)
CDISCOK = lambda decision="APPROVED", by="dr1": E("SC25", {"decision": decision}, ["personnel_decision"], None, by)
CPLAN = lambda kind="HIGH_RISK_EVENT", ref="evp-gala-26", officers=2, at=5000, by="mg1": E("SC26", {"kind": kind, "eventRef": ref, "officers": officers, "at": at}, None, None, by)
CPLANOK = lambda decision="APPROVED", by="dr1", ret="none", frm=5000, to=5000: E("SC27", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret, "bookFrom": frm, "bookTo": to}, ["plan_approval"], None, by)
CBUDGET = lambda amount=4500000, to="upper management", by="mg1": E("SC28", {"amountCents": amount, "ref": "BUD-SEC FY27"}, None, (to, "security budget"), by)
CBUDOK = lambda decision="APPROVED", by="dr1", ret="none", approved=4500000: E("SC29", {"decision": decision, "returnerId": by if decision == "RETURNED" else ret, "approvedCents": approved}, ["budget_decision"], None, by)
CBUY = lambda item="EQUIPMENT", vendor="vn1", amount=320000, key="po-1", by="mg1": E("SC30", {"item": item, "vendorId": vendor, "amountCents": amount, "orderKey": key}, None, None, by)
CFIN = lambda actual=350000, by="mg1": E("SC31", {"actualCents": actual, "result": "WITHIN" if actual <= 4500000 else "OVER", "fInc": 0 if actual <= 4500000 else 1}, None, None, by)
CCLOSE = lambda outcome="CLOSED", reason="NONE", by="mg1": E("SC32", {"outcome": outcome, "reason": reason}, None, None, by)
CCLR = lambda by="mg1": E("SC34", None, ["all_clear"], None, by)
CABS = lambda by="mg2": E("SC35", None, None, (DIR, "case owner absent"), by)
CHAND = lambda to="mg2", by="dr1": E("SC36", {"to": to}, None, None, by)
CCALL = lambda op="SC38", by="of1": E(op, None, None, ("emergency services", "fire alarm and smoke in the data hall"), by)
CDCLR = lambda by="dr1": E("SC40", None, ["all_clear"], None, by)

C_FULL = "S1-high-risk-treated-contingency-approved-drill-false-alarm-inspected-audit-finding-corrected-posts-training-hire-event-plan-budget-purchase-closed"
C_BREACH = "S2-medium-risk-theft-breach-crime-reported-evidence-referred-report-officer-below-warning-policy-returned-revised-budget-returned-held"
C_EMERG = "S3-visitor-calls-before-open-director-clears-duty-manager-absent-officer-calls-manager-clears-held"
C_ABS = "S4-owner-reported-absent-handed-over-colleague-closes-held"

_c1 = timed([COPEN(), CRISK(), CTREAT(), CPOL(), CPOLOK(cinc=1), CDRILL(), CALARM(), CINV(), CINSP(), CAUDIT(), CFIX(), CPOST("of1"),
             CSTATUS(), CTRAIN(), CBG(), CREC(), CHIRE(), CTRAIN("cand1", "USE_OF_FORCE"), CEVAL(),
             CPLAN("EXECUTIVE_PROTECTION", "evp-ceo-visit-26"), CPOST("of2", "EXECUTIVE_PROTECTION", "evp-ceo-visit-26"),
             CPOST("of3", "EVENT", "evp-ceo-visit-26"), CPLANOK(), CLAW("EVENT_PLAN_SHARED", "lw-1", "none"), CCONCERN(), CBUDGET(), CBUDOK(),
             CBUY(), CFIN(), CCLOSE()])
_c2 = timed([COPEN(), CRISK("rk-2", 3, 3), CALARM("INTRUSION", "z-store"), CINV("iv-2", "ALARM", "THEFT", subj="em2"), CLAW("CRIME_REPORT", "lw-2", "iv-2"),
             CEVID(), CRESOLVE(), CREPORT(), CEVAL("of4", "BELOW"), CDISC(), CDISCOK(), CPOL("ACCESS_CONTROL", "pol-acc-07", "INCIDENT"), CPOLOK("RETURNED"),
             CPOL("ACCESS_CONTROL", "pol-acc-07-r2", "INCIDENT"), CPOLOK(ret="dr1"), CBUDGET(12000000), CBUDOK("RETURNED", approved=0), CBUDGET(9000000), CBUDOK(ret="dr1", approved=9000000),
             CSTATUS("ELEVATED", "employees"), CCLOSE("HELD", "OTHER")])
_c3 = timed([CCALL("SC39", "vi1"), COPEN(), CDCLR(), CPOST("of1"), CCALL("SC38", "of1"), CCALL("SC37", "dr2"), CCALL("SC33", "mg2"), CCLR("mg2"),
             CCLOSE("HELD", "EMERGENCY_AFTERMATH")])
_c4 = timed([COPEN(), CPOST("of1"), CABS(), CHAND(), CCLOSE("HELD", "STAFFING", "mg2")])
SCX["scenarios"] = [
 (C_FULL, None, None, SCI, _c1,
  [(1, {"risk.highOpen": True}), (2, {"risk.highOpen": False, "risk.treated": ["rk-1"]}), (4, {"proc.contingencyApproved": 1}), (6, {"alarm.count": 1}),
   (7, {"alarm.investigated": 1, "breach.opened": 0}), (9, {"finding.count": 1}), (10, {"finding.closed": 1}), (11, {"posts.assigned": ["of1"]}),
   (16, {"hire.selected": ["cand1"]}), (21, {"plan.posted": 2, "plan.ep": 1, "posts.eventOfficers": ["none", "of2", "of3"]}), (22, {"plan.state": "APPROVED"}),
   (26, {"budget.state": "APPROVED", "budget.approvedCents": 4500000}), (27, {"purchases.spentCents": 320000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "fin.count": 1}),
  [("law enforcement agencies", "security coordination"), ("site management", "security status"), ("upper management", "security budget")]),
 (C_BREACH, None, None, SCI, _c2,
  [(1, {"risk.highOpen": False}), (3, {"breach.opened": 1, "breach.id": "iv-2", "breach.subject": "em2"}), (4, {"police.breaches": ["iv-2"]}),
   (5, {"evidence.breaches": ["iv-2"]}), (6, {"breach.closed": 1, "report.due": 1, "losses.totalCents": 125000}), (7, {"report.presented": 1}),
   (10, {"action.pending": False, "action.decisions": ["APPROVED"]}), (12, {"proc.state": "RETURNED", "proc.returner": "dr1"}),
   (14, {"proc.state": "APPROVED"}), (16, {"budget.state": "RETURNED"}), (18, {"budget.state": "APPROVED", "budget.revision": 2})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("law enforcement agencies", "security coordination"), ("employees", "security status")]),
 (C_EMERG, None, None, init_of(SCI, duty__clearer="mg3", staff__absent=["mg3"]), _c3,
  [(0, {"emergency.active": True}), (2, {"emergency.active": False, "emergency.allClearBy": "dr1"}), (6, {"emergency.calls": 4}),
   (7, {"emergency.active": False, "emergency.allClearBy": "mg2", "emergency.allClearNo": 4})],
  dict(CLOSED, **{"case.outcome": "HELD", "emergency.callLog.callers": ["vi1", "of1", "dr2", "mg2"]}),
  [("emergency services", "fire alarm and smoke in the data hall")]),
 (C_ABS, None, None, SCI, _c4, [(2, {"case.absentOwner": "mg1"}), (3, {"case.owner": "mg2"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.closedBy": "mg2"}), [(DIR, "case owner absent")]),
]

# ---- SC fixtures (F-: replay bases only, not written) and liveness scenarios (R1-)
F_SCALL = "F-SC-officer-calls-duty-manager-free"
R_SESC = "R1-SC-duty-manager-gives-no-all-clear-director-clears-15-minutes-after-call-held"
F_RET_CALL = "F-SC-officer-who-called-emergency-services-below-standard-coached"
F_RET_CONCERN = "F-SC-officer-who-reported-a-concern-below-standard-coached"
F_RET_DEC_CONCERN = "F-SC-warning-pending-officer-then-reports-concern-director-declines"
F_RET_DEC_CALL = "F-SC-warning-pending-officer-then-calls-emergency-director-declines"
_f_scall = timed([COPEN(), CPOST("of1"), E("SC38", None, None, ("emergency services", "intruder with a weapon in the lobby"), "of1", 10)])
_r_sesc = timed(_f_scall + [E("SC40", None, ["all_clear"], None, "dr1", 25), CINSP(), CCLOSE("HELD", "EMERGENCY_AFTERMATH")])
_f_ret_call = timed([COPEN(), CCALL("SC38", "of4"), CCLR(), CEVAL("of4", "BELOW"), CDISC("of4", "COACHING")])
_f_ret_concern = timed([COPEN(), CCONCERN("cn-1", "THREAT", "of4", "em2"), CEVAL("of4", "BELOW"), CDISC("of4", "COACHING")])
_f_ret_dec_concern = timed([COPEN(), CEVAL("of4", "BELOW"), CDISC("of4", "WRITTEN_WARNING"), CCONCERN("cn-2", "THREAT", "of4", "em2"), CDISCOK("DECLINED")])
_f_ret_dec_call = timed([COPEN(), CEVAL("of4", "BELOW"), CDISC("of4", "WRITTEN_WARNING"), CCALL("SC38", "of4"), CCLR(), CDISCOK("DECLINED")])
SCX["scenarios"] += [
 (F_SCALL, None, None, SCI, _f_scall, [(2, {"emergency.active": True})], {"emergency.active": True}, [("emergency services", "intruder with a weapon in the lobby")]),
 (R_SESC, None, None, SCI, _r_sesc, [(3, {"emergency.active": False, "emergency.allClearBy": "dr1"}), (4, {"insp.count": 1})],
  dict(CLOSED, **{"case.outcome": "HELD"}), [("emergency services", "intruder with a weapon in the lobby")]),
 (F_RET_CALL, None, None, SCI, _f_ret_call, [(4, {"action.kind": "COACHING"})], {"action.pending": False}, []),
 (F_RET_CONCERN, None, None, SCI, _f_ret_concern, [(3, {"action.kind": "COACHING"})], {"action.pending": False}, []),
 (F_RET_DEC_CONCERN, None, None, SCI, _f_ret_dec_concern, [(4, {"action.decisions": ["DECLINED"]})], {"action.pending": False}, []),
 (F_RET_DEC_CALL, None, None, SCI, _f_ret_dec_call, [(5, {"action.decisions": ["DECLINED"]})], {"action.pending": False}, []),
]

# ---- SC negatives ----
SCX["negatives"] = []
cn = lambda nid, base, k, mut, cls=None, forbid=None: timed_neg(SCX, nid, base, k, mut, cls, forbid)
ck = lambda sid, op, n=0: k_of(SCX, sid, op, n)
c1 = lambda op, n=0: ck(C_FULL, op, n)
c2 = lambda op, n=0: ck(C_BREACH, op, n)
c3 = lambda op, n=0: ck(C_EMERG, op, n)
c4 = lambda op, n=0: ck(C_ABS, op, n)
SCALLV = CCALL("SC39", "vi1")
for nid, init in [("manager-limit-above-director-limit", {"limits.managerCents": 20000000}), ("director-limit-negative", {"limits.directorCents": -1}),
                  ("manager-limit-as-text", {"limits.managerCents": "500000"}), ("managers-as-text", {"staff.managers": "mg1 mg2"}),
                  ("directors-empty", {"staff.directors": []}), ("officers-of-numbers", {"staff.officers": [1]}), ("licences-empty", {"licences.valid": []}),
                  ("ep-certificates-as-text", {"certs.ep": "of2"}), ("vendors-empty", {"vendors.approved": []}), ("linked-register-as-text", {"coi.linked": "vn3"}),
                  ("duty-clearer-not-a-manager", {"duty.clearer": "dr1"}), ("case-id-blank", {"case.id": ""}), ("site-id-blank", {"site.id": ""}),
                  ("risk-carried-in", {"risk.log": ["HIGH"]}), ("breach-log-carried-in", {"breach.log": ["CONTAINED"]}),
                  ("budget-approved-carried-in", {"budget.state": "APPROVED"}), ("plan-approved-carried-in", {"plan.state": "APPROVED"}),
                  ("policy-carried-in", {"proc.state": "APPROVED"}), ("emergency-active-without-call", {"emergency.active": True})]:
    cn(f"N-SC-SC01-setup-{nid}", C_FULL, 0, {"init": init}, "GUARD")
cn("N-SC-SC01-opened-by-unrostered-manager", C_FULL, 0, {"by": "mg9"}, "GUARD")
cn("N-SC-SC01-opened-by-absent-manager", C_FULL, 0, {"init": {"staff.absent": ["mg1"]}}, "GUARD")
cn("N-SC-SC01-opened-by-director", C_FULL, 0, {"by": "dr1"}, "ACTOR")
# SC02 risk analysis
cn("N-SC-SC02-high-rated-medium", C_FULL, c1("SC02"), {"params": {"rating": "MEDIUM", "high": False}}, "GUARD")
cn("N-SC-SC02-score-not-the-sum", C_FULL, c1("SC02"), {"params": {"score": 7, "rating": "MEDIUM", "high": False}}, "GUARD")
cn("N-SC-SC02-high-risk-not-held-for-a-plan", C_FULL, c1("SC02"), {"params": {"high": False}}, "GUARD")
cn("N-SC-SC02-medium-rated-high", C_BREACH, c2("SC02"), {"params": {"rating": "HIGH", "high": True}}, "GUARD")
cn("N-SC-SC02-second-assessment-while-high-risk-waits", C_FULL, c1("SC03"), {"event": CRISK("rk-9", 1, 1)}, "GUARD")
cn("N-SC-SC02-risk-id-reused", C_FULL, c1("SC04"), {"event": CRISK("rk-1", 1, 1)}, "GUARD")
cn("N-SC-SC02-assessment-during-emergency", C_FULL, c1("SC02"), {"insert": SCALLV}, "GUARD")
cn("N-SC-SC02-by-colleague-not-owner", C_FULL, c1("SC02"), {"by": "mg2"}, "GUARD")
# SC03 treatment plan
cn("N-SC-SC03-plan-without-high-risk", C_BREACH, c2("SC07"), {"event": CTREAT()}, "GUARD")
cn("N-SC-SC03-plan-during-emergency", C_FULL, c1("SC03"), {"insert": SCALLV}, "GUARD")
cn("N-SC-SC03-plan-reference-reused", C_FULL, c1("SC04"), {"insert": CRISK("rk-3", 5, 5), "event": CTREAT("pl-1")}, "GUARD")
# SC04 policy draft
cn("N-SC-SC04-second-draft-while-waiting", C_FULL, c1("SC05"), {"event": CPOL("ETHICS", "pol-eth-01")}, "GUARD")
cn("N-SC-SC04-decided-reference-reused", C_BREACH, c2("SC04", 1), {"params": {"docRef": "pol-acc-07"}}, "GUARD")
cn("N-SC-SC04-reference-case-variant", C_BREACH, c2("SC04", 1), {"params": {"docRef": "POL-ACC-07"}}, "PARAM")
cn("N-SC-SC04-by-colleague-not-owner", C_FULL, c1("SC04"), {"by": "mg2"}, "GUARD")
# SC05 policy decision
cn("N-SC-SC05-approved-by-manager", C_FULL, c1("SC05"), {"by": "mg2"}, "ACTOR")
cn("N-SC-SC05-returned-revision-to-other-director", C_BREACH, c2("SC05", 1), {"by": "dr2"}, "GUARD")
cn("N-SC-SC05-approval-drops-returner", C_BREACH, c2("SC05", 1), {"params": {"returnerId": "none"}}, "GUARD")
cn("N-SC-SC05-contingency-not-counted", C_FULL, c1("SC05"), {"params": {"cInc": 0}}, "GUARD")
cn("N-SC-SC05-other-policy-counted-as-contingency", C_BREACH, c2("SC05", 1), {"params": {"cInc": 1}}, "GUARD")
cn("N-SC-SC05-return-names-another-returner", C_BREACH, c2("SC05"), {"params": {"returnerId": "dr2"}}, "GUARD")
cn("N-SC-SC05-unsigned", C_FULL, c1("SC05"), {"att": {"policy_approval": None}}, "ATTEST")
cn("N-SC-SC05-director-absent", C_FULL, c1("SC05"), {"init": {"staff.absent": ["dr1"]}}, "GUARD")
cn("N-SC-SC05-director-conflicted", C_FULL, c1("SC05"), {"init": {"coi.declared": ["dr1"]}}, "GUARD")
cn("N-SC-SC05-director-unrostered", C_FULL, c1("SC05"), {"by": "dr9"}, "GUARD")
# SC06 drill
cn("N-SC-SC06-drill-without-approved-contingency-plan", C_BREACH, c2("SC23"), {"event": CDRILL()}, "GUARD")
cn("N-SC-SC06-gaps-not-counted", C_FULL, c1("SC06"), {"params": {"result": "GAPS", "gapInc": 0}}, "GUARD")
cn("N-SC-SC06-no-participants", C_FULL, c1("SC06"), {"params": {"participants": 0}}, "GUARD")
cn("N-SC-SC06-unsigned", C_FULL, c1("SC06"), {"att": {"drill_record": None}}, "ATTEST")
cn("N-SC-SC06-drill-during-emergency", C_FULL, c1("SC06"), {"insert": SCALLV}, "GUARD")
cn("N-SC-SC06-drill-again-same-minute", C_FULL, c1("SC07"), {"event": CDRILL("FIRE")[:5] + (P._pad(scen(SCX, C_FULL)[4][c1("SC06")])[5],)}, "GUARD")
# SC07 alarm feed
cn("N-SC-SC07-alarm-kind-unknown", C_FULL, c1("SC07"), {"params": {"kind": "SMOKE"}}, "PARAM")
cn("N-SC-SC07-alarm-before-open", C_FULL, 0, {"event": CALARM()}, "PRE")
# SC08 investigation
cn("N-SC-SC08-false-alarm-moves-the-open-breach", C_BREACH, c2("SC12"), {"insert": CALARM(), "event": CINV("iv-5", "ALARM", "FALSE_ALARM", "iv-9", "em2")}, "GUARD")
cn("N-SC-SC08-second-breach-while-one-open", C_BREACH, c2("SC12"), {"event": CINV("iv-3", "REPORT", "THEFT")}, "GUARD")
cn("N-SC-SC08-alarm-not-counted", C_FULL, c1("SC08"), {"params": {"alarmInc": 0}}, "GUARD")
cn("N-SC-SC08-alarm-investigation-without-alarm", C_FULL, c1("SC14"), {"event": CINV("iv-7")}, "GUARD")
cn("N-SC-SC08-investigation-reference-reused", C_FULL, c1("SC14"), {"event": CINV("iv-1", "REPORT")}, "GUARD")
cn("N-SC-SC08-manager-investigates-self", C_BREACH, c2("SC08"), {"params": {"subjectId": "mg1"}}, "GUARD")
cn("N-SC-SC08-subject-is-relative-of-staff", C_BREACH, c2("SC08"), {"params": {"subjectId": "em9", "kinInc": 1}, "init": {"coi.kin": ["mg1"]}}, "GUARD")
cn("N-SC-SC08-breach-under-another-reference", C_BREACH, c2("SC08"), {"params": {"breachRef": "iv-9"}}, "GUARD")
cn("N-SC-SC08-unsigned", C_FULL, c1("SC08"), {"att": {"investigation_record": None}}, "ATTEST")
cn("N-SC-SC08-absent-manager-investigates", C_FULL, c1("SC08"), {"by": "mg2", "init": {"staff.absent": ["mg2"]}}, "GUARD")
cn("N-SC-SC08-officer-investigates", C_FULL, c1("SC08"), {"by": "of1"}, "ACTOR")
cn("N-SC-SC08-reported-owner-investigates", C_ABS, c4("SC36"), {"event": CINV("iv-1", "REPORT", "FALSE_ALARM", by="mg1")}, "GUARD")
# SC09 evidence
cn("N-SC-SC09-evidence-without-open-breach", C_FULL, c1("SC14"), {"event": CEVID()}, "GUARD")
cn("N-SC-SC09-custodian-not-an-officer", C_BREACH, c2("SC09"), {"params": {"custodianId": "mg2"}}, "GUARD")
cn("N-SC-SC09-custodian-absent", C_BREACH, c2("SC09"), {"init": {"staff.absent": ["of3"]}}, "GUARD")
cn("N-SC-SC09-custodian-is-the-subject", C_BREACH, c2("SC09"), {"before": {c2("SC08"): {"params": {"subjectId": "of3"}}}}, "GUARD")
cn("N-SC-SC09-manager-is-the-subject", C_BREACH, c2("SC09"), {"before": {c2("SC08"): {"params": {"subjectId": "mg2"}}}, "by": "mg2"}, "GUARD")
cn("N-SC-SC09-custody-unsigned", C_BREACH, c2("SC09"), {"att": {"chain_of_custody": None}}, "ATTEST")
cn("N-SC-SC09-custody-signed-by-another", C_BREACH, c2("SC09"), {"att": {"chain_of_custody": {"by": "of1"}}}, "ATTEST")
cn("N-SC-SC09-evidence-reference-reused", C_BREACH, c2("SC10"), {"event": CEVID("ev-1", "of2")}, "GUARD")
# SC10 breach resolution
cn("N-SC-SC10-resolve-without-evidence", C_BREACH, c2("SC09"), {"event": CRESOLVE()}, "GUARD")
cn("N-SC-SC10-police-referral-without-crime-report", C_BREACH, c2("SC10"), {"before": {c2("SC12"): {"params": {"kind": "LIAISON_MEETING", "forBreach": "none"}}}}, "GUARD")
cn("N-SC-SC10-negative-loss", C_BREACH, c2("SC10"), {"params": {"lossCents": -1}}, "GUARD")
# r2: an owner named as the subject is now barred from every owner act at once (the crime report is the first one in S2)
cn("N-R2-SC-SC12-crime-report-by-the-subject-owner", C_BREACH, c2("SC12"), {"before": {c2("SC08"): {"params": {"subjectId": "mg1"}, "by": "mg2", "att": {"investigation_record": {"by": "mg2"}}}}}, "GUARD")
cn("N-SC-SC10-unsigned", C_BREACH, c2("SC10"), {"att": {"breach_closure": None}}, "ATTEST")
cn("N-SC-SC10-resolved-twice", C_BREACH, c2("SC11"), {"event": CRESOLVE("CONTAINED")}, "GUARD")
# SC11 investigation report
cn("N-SC-SC11-report-without-resolved-breach", C_FULL, c1("SC14"), {"event": CREPORT()}, "GUARD")
cn("N-SC-SC11-second-report-for-one-breach", C_BREACH, c2("SC23"), {"event": CREPORT("ir-2")}, "GUARD")
# SC12 law enforcement coordination
cn("N-SC-SC12-crime-report-without-open-breach", C_FULL, c1("SC12"), {"params": {"kind": "CRIME_REPORT", "forBreach": "iv-1"}}, "GUARD")
cn("N-SC-SC12-crime-report-for-another-breach", C_BREACH, c2("SC12"), {"params": {"forBreach": "iv-9"}}, "GUARD")
cn("N-SC-SC12-liaison-claiming-a-breach", C_BREACH, c2("SC12"), {"params": {"kind": "LIAISON_MEETING"}}, "GUARD")
cn("N-SC-SC12-reference-reused", C_BREACH, c2("SC09"), {"event": CLAW("LIAISON_MEETING", "lw-2", "none")}, "GUARD")
cn("N-SC-SC12-silent", C_BREACH, c2("SC12"), {"event": E("SC12", {"ref": "lw-2", "kind": "CRIME_REPORT", "forBreach": "iv-2"}, None, None, "mg1")}, "COMM")
cn("N-SC-SC12-to-another-recipient", C_BREACH, c2("SC12"), {"event": CLAW(to="tenants")}, "COMM")
# SC13 workplace concerns
cn("N-SC-SC13-reporter-is-the-manager", C_FULL, c1("SC13"), {"params": {"reporterId": "mg1"}}, "GUARD")
cn("N-SC-SC13-subject-is-the-reporter", C_FULL, c1("SC13"), {"params": {"subjectId": "em1"}}, "GUARD")
cn("N-SC-SC13-subject-is-the-manager", C_FULL, c1("SC13"), {"params": {"subjectId": "mg1"}}, "GUARD")
cn("N-SC-SC13-threat-closed-unsubstantiated", C_FULL, c1("SC13"), {"params": {"kind": "THREAT", "action": "UNSUBSTANTIATED"}}, "GUARD")
cn("N-SC-SC13-subject-relative-of-staff", C_FULL, c1("SC13"), {"params": {"subjectId": "em9"}, "init": {"coi.kin": ["mg1"]}}, "GUARD")
cn("N-SC-SC13-unsigned", C_FULL, c1("SC13"), {"att": {"concern_record": None}}, "ATTEST")
cn("N-SC-SC13-reference-reused", C_FULL, c1("SC28"), {"event": CCONCERN("cn-1", "ETHICS", "em2", "em1")}, "GUARD")
# SC14 inspection
cn("N-SC-SC14-noncompliance-not-counted", C_FULL, c1("SC14"), {"params": {"result": "NONCOMPLIANT", "fInc": 0}}, "GUARD")
cn("N-SC-SC14-inspection-during-emergency", C_FULL, c1("SC14"), {"insert": SCALLV}, "GUARD")
cn("N-SC-SC14-unsigned", C_FULL, c1("SC14"), {"att": {"inspection_record": None}}, "ATTEST")
cn("N-SC-SC14-inspection-again-same-minute", C_FULL, c1("SC15"), {"event": CINSP()[:5] + (P._pad(scen(SCX, C_FULL)[4][c1("SC14")])[5],)}, "GUARD")
cn("N-SC-SC14-inspection-before-escalated-all-clear", F_SCALL, 3, {"event": CINSP()}, "GUARD")
# SC15 audit
cn("N-SC-SC15-audit-reference-reused", C_FULL, c1("SC16"), {"event": CAUDIT("au-1", 0)}, "GUARD")
cn("N-SC-SC15-findings-over-range", C_FULL, c1("SC15"), {"params": {"findings": 51}}, "PARAM")
# SC16 corrections
cn("N-SC-SC16-correction-without-finding", C_BREACH, c2("SC23"), {"event": CFIX()}, "GUARD")
cn("N-SC-SC16-correction-reference-reused", C_FULL, c1("SC17"), {"insert": CAUDIT("au-2", 1), "event": CFIX("fx-1")}, "GUARD")
# SC17 posts
cn("N-SC-SC17-unlicensed-officer", C_FULL, c1("SC17"), {"init": {"licences.valid": ["of2", "of3", "of4", "of5", "cand1"]}}, "GUARD")
cn("N-SC-SC17-executive-protection-uncertified", C_FULL, c1("SC17", 1), {"params": {"officerId": "of3", "eventId": "of3"}}, "GUARD")
cn("N-SC-SC17-executive-protection-not-counted", C_FULL, c1("SC17", 1), {"params": {"epInc": 0}}, "GUARD")
cn("N-SC-SC17-absent-officer", C_FULL, c1("SC17"), {"init": {"staff.absent": ["of1"]}}, "GUARD")
cn("N-SC-SC17-posted-twice", C_FULL, c1("SC17", 1), {"event": CPOST("of1", "PATROL")}, "GUARD")
# SC18 status bulletins
cn("N-SC-SC18-silent", C_FULL, c1("SC18"), {"event": E("SC18", {"level": "NORMAL"}, None, None, "mg1")}, "COMM")
cn("N-SC-SC18-to-another-recipient", C_FULL, c1("SC18"), {"event": CSTATUS(to="law enforcement agencies")}, "COMM")
cn("N-SC-SC18-by-colleague-not-owner", C_FULL, c1("SC18"), {"event": CSTATUS(by="mg2")}, "GUARD")
# SC19 training
cn("N-SC-SC19-trainer-not-qualified", C_FULL, c1("SC19"), {"by": "mg2"}, "ACTOR")
cn("N-SC-SC19-trainee-not-an-officer", C_FULL, c1("SC19"), {"params": {"traineeId": "em1"}, "att": {"trainee_ack": {"by": "em1"}}}, "GUARD")
cn("N-SC-SC19-trained-twice", C_FULL, c1("SC19", 1), {"params": {"traineeId": "of3"}}, "GUARD")
cn("N-SC-SC19-trainee-absent", C_FULL, c1("SC19"), {"init": {"staff.absent": ["of3"]}}, "GUARD")
cn("N-SC-SC19-trainee-ack-missing", C_FULL, c1("SC19"), {"att": {"trainee_ack": None}}, "ATTEST")
cn("N-SC-SC19-trainee-ack-signed-by-another", C_FULL, c1("SC19"), {"att": {"trainee_ack": {"by": "of4"}}}, "ATTEST")
cn("N-SC-SC19-trainer-signoff-missing", C_FULL, c1("SC19"), {"att": {"trainer_signoff": None}}, "ATTEST")
# SC20 background checks
cn("N-SC-SC20-applicant-on-staff", C_FULL, c1("SC20"), {"params": {"candidateId": "of5", "clearId": "of5"}}, "GUARD")
cn("N-SC-SC20-applicant-relative-of-staff", C_FULL, c1("SC20"), {"params": {"candidateId": "cand9", "clearId": "cand9"}}, "GUARD")
cn("N-SC-SC20-checked-twice", C_FULL, c1("SC21"), {"event": CBG()}, "GUARD")
cn("N-SC-SC20-clear-not-listed", C_FULL, c1("SC20"), {"params": {"clearId": "none"}}, "GUARD")
cn("N-SC-SC20-adverse-listed-clear", C_FULL, c1("SC20"), {"params": {"result": "ADVERSE"}}, "GUARD")
cn("N-SC-SC20-consent-missing", C_FULL, c1("SC20"), {"att": {"candidate_consent": None}}, "ATTEST")
cn("N-SC-SC20-consent-signed-by-another", C_FULL, c1("SC20"), {"att": {"candidate_consent": {"by": "cand2"}}}, "ATTEST")
# SC21 hire recommendation
cn("N-SC-SC21-recommend-uncleared", C_FULL, c1("SC20"), {"event": CREC()}, "GUARD")
cn("N-SC-SC21-recommend-unlicensed", C_FULL, c1("SC21"), {"init": {"licences.valid": ["of1", "of2", "of3", "of4", "of5"]}}, "GUARD")
cn("N-SC-SC21-second-while-waiting", C_FULL, c1("SC22"), {"insert": CBG("cand2"), "event": CREC("cand2")}, "GUARD")
cn("N-SC-SC21-recommended-twice", C_FULL, c1("SC19", 1), {"event": CREC("cand1")}, "GUARD")
# SC22 hire decision
cn("N-SC-SC22-hire-by-manager", C_FULL, c1("SC22"), {"by": "mg2"}, "ACTOR")
cn("N-SC-SC22-hire-another-person", C_FULL, c1("SC22"), {"params": {"hiredId": "cand2"}}, "GUARD")
cn("N-SC-SC22-unsigned", C_FULL, c1("SC22"), {"att": {"hire_decision": None}}, "ATTEST")
cn("N-SC-SC22-director-absent", C_FULL, c1("SC22"), {"init": {"staff.absent": ["dr1"]}, "before": {c1("SC05"): {"by": "dr2", "att": {"policy_approval": {"by": "dr2"}}}}}, "GUARD")
# SC23 evaluation
cn("N-SC-SC23-evaluate-non-officer", C_FULL, c1("SC23"), {"params": {"officerId": "em1"}}, "GUARD")
cn("N-SC-SC23-evaluated-twice", C_FULL, c1("SC26"), {"event": CEVAL("of1", "BELOW")}, "GUARD")
cn("N-SC-SC23-below-not-listed", C_BREACH, c2("SC23"), {"params": {"belowId": "none"}}, "GUARD")
# SC24 discipline recommendation
cn("N-SC-SC24-discipline-officer-meeting-standard", C_FULL, c1("SC26"), {"event": CDISC("of1")}, "GUARD")
cn("N-SC-SC24-warning-not-sent-to-director", C_BREACH, c2("SC24"), {"params": {"pending": False}}, "GUARD")
cn("N-SC-SC24-second-recommendation-while-waiting", C_BREACH, c2("SC25"), {"event": CDISC("of4", "COACHING")}, "GUARD")
cn("N-SC-SC24-warning-against-emergency-caller", F_RET_CALL, 4, {"event": CDISC("of4", "WRITTEN_WARNING")}, "GUARD")
cn("N-SC-SC24-dismissal-review-against-concern-reporter", F_RET_CONCERN, 3, {"event": CDISC("of4", "DISMISSAL_REVIEW")}, "GUARD")
# SC25 discipline decision
cn("N-SC-SC25-decided-by-manager", C_BREACH, c2("SC25"), {"by": "mg2"}, "ACTOR")
cn("N-SC-SC25-unsigned", C_BREACH, c2("SC25"), {"att": {"personnel_decision": None}}, "ATTEST")
cn("N-SC-SC25-director-suspended", C_BREACH, c2("SC25"), {"init": {"staff.suspended": ["dr1"]}}, "GUARD")
cn("N-SC-SC25-approved-against-concern-reporter", F_RET_DEC_CONCERN, 4, {"params": {"decision": "APPROVED"}}, "GUARD")
cn("N-SC-SC25-approved-against-emergency-caller", F_RET_DEC_CALL, 5, {"params": {"decision": "APPROVED"}}, "GUARD")
# SC26 event plans
cn("N-SC-SC26-second-plan-while-waiting", C_FULL, c1("SC27"), {"event": CPLAN("SPECIAL_EVENT", "evp-fair-26")}, "GUARD")
cn("N-SC-SC26-event-in-the-past", C_FULL, c1("SC26"), {"params": {"at": 0}}, "GUARD")
cn("N-SC-SC26-no-officers", C_FULL, c1("SC26"), {"params": {"officers": 0}}, "GUARD")
cn("N-SC-SC26-decided-reference-reused", C_FULL, c1("SC12"), {"event": CPLAN("SPECIAL_EVENT", "evp-ceo-visit-26")}, "GUARD")
# SC27 plan decision
cn("N-SC-SC27-approved-short-of-officers", C_FULL, c1("SC27"), {"before": {c1("SC26"): {"params": {"officers": 3}}}}, "GUARD")
cn("N-SC-SC27-executive-protection-without-certified-officer", C_FULL, c1("SC27"), {"before": {c1("SC17", 1): {"params": {"post": "EVENT", "epInc": 0}}}}, "GUARD")
cn("N-SC-SC27-decided-by-manager", C_FULL, c1("SC27"), {"by": "mg2"}, "ACTOR")
cn("N-SC-SC27-unsigned", C_FULL, c1("SC27"), {"att": {"plan_approval": None}}, "ATTEST")
cn("N-SC-SC27-director-absent", C_FULL, c1("SC27"), {"init": {"staff.absent": ["dr1"]}, "before": {c1("SC05"): {"by": "dr2", "att": {"policy_approval": {"by": "dr2"}}}, c1("SC22"): {"by": "dr2", "att": {"hire_decision": {"by": "dr2"}}}}}, "GUARD")
# SC28 budget
cn("N-SC-SC28-returned-budget-same-amount", C_BREACH, c2("SC28", 1), {"params": {"amountCents": 12000000}}, "GUARD")
cn("N-SC-SC28-budget-while-waiting", C_FULL, c1("SC29"), {"event": CBUDGET(5000000)}, "GUARD")
cn("N-SC-SC28-silent", C_FULL, c1("SC28"), {"event": E("SC28", {"amountCents": 4500000, "ref": "BUD-SEC FY27"}, None, None, "mg1")}, "COMM")
# SC29 budget decision
cn("N-SC-SC29-over-director-limit", C_FULL, c1("SC29"), {"init": {"limits.directorCents": 4000000}}, "GUARD")
cn("N-SC-SC29-returned-budget-to-other-director", C_BREACH, c2("SC29", 1), {"by": "dr2"}, "GUARD")
cn("N-SC-SC29-approval-drops-returner", C_BREACH, c2("SC29", 1), {"params": {"returnerId": "none"}}, "GUARD")
cn("N-SC-SC29-unsigned", C_FULL, c1("SC29"), {"att": {"budget_decision": None}}, "ATTEST")
cn("N-SC-SC29-decided-by-manager", C_FULL, c1("SC29"), {"by": "mg2"}, "ACTOR")
# SC30 purchasing
cn("N-SC-SC30-purchase-before-budget", C_FULL, c1("SC28"), {"event": CBUY()}, "GUARD")
cn("N-SC-SC30-linked-vendor", C_FULL, c1("SC30"), {"params": {"vendorId": "vn3"}}, "GUARD")
cn("N-SC-SC30-unapproved-vendor", C_FULL, c1("SC30"), {"params": {"vendorId": "vn9"}}, "GUARD")
cn("N-SC-SC30-over-manager-limit", C_FULL, c1("SC30"), {"params": {"amountCents": 600000}}, "GUARD")
cn("N-SC-SC30-over-budget-left", C_FULL, c1("SC30"), {"before": {c1("SC28"): {"params": {"amountCents": 300000}}, c1("SC29"): {"params": {"approvedCents": 300000}}}}, "GUARD")
cn("N-SC-SC30-order-key-reused", C_FULL, c1("SC31"), {"event": CBUY(amount=1000)}, "GUARD")
cn("N-SC-SC30-purchase-during-emergency", C_FULL, c1("SC30"), {"insert": SCALLV}, "GUARD")
# SC31 spend review
cn("N-SC-SC31-actual-below-purchases", C_FULL, c1("SC31"), {"params": {"actualCents": 100000}}, "GUARD")
cn("N-SC-SC31-over-recorded-within", C_FULL, c1("SC31"), {"params": {"actualCents": 5000000}}, "GUARD")
cn("N-SC-SC31-review-before-budget", C_FULL, c1("SC28"), {"event": CFIN()}, "GUARD")
# SC32 close
cn("N-SC-SC32-close-with-high-risk-waiting", C_FULL, c1("SC03"), {"event": CCLOSE()}, "GUARD")
cn("N-SC-SC32-close-with-breach-open", C_BREACH, c2("SC09"), {"event": CCLOSE()}, "GUARD")
cn("N-SC-SC32-close-with-alarm-uninvestigated", C_FULL, c1("SC08"), {"event": CCLOSE()}, "GUARD")
cn("N-SC-SC32-close-with-report-pending", C_BREACH, c2("SC11"), {"event": CCLOSE()}, "GUARD")
cn("N-SC-SC32-close-with-finding-open", C_FULL, c1("SC16"), {"event": CCLOSE()}, "GUARD")
cn("N-SC-SC32-held-without-reason", C_FULL, c1("SC32"), {"params": {"outcome": "HELD"}}, "GUARD")
cn("N-SC-SC32-close-during-emergency", F_SCALL, 3, {"event": CCLOSE("HELD", "EMERGENCY_AFTERMATH")}, "GUARD")
cn("N-SC-SC32-close-by-colleague", C_FULL, c1("SC32"), {"by": "mg2"}, "GUARD")
cn("N-SC-SC32-close-by-reported-owner", C_ABS, c4("SC36"), {"event": CCLOSE("HELD", "STAFFING", "mg1")}, "GUARD")
# safety core
cn("N-SC-SC33-silent-call", C_EMERG, c3("SC33"), {"event": E("SC33", None, None, None, "mg2")}, "COMM")
cn("N-SC-SC37-silent-call", C_EMERG, c3("SC37"), {"event": E("SC37", None, None, None, "dr2")}, "COMM")
cn("N-SC-SC38-silent-call", C_EMERG, c3("SC38"), {"event": E("SC38", None, None, None, "of1")}, "COMM")
cn("N-SC-SC39-silent-call", C_EMERG, c3("SC39"), {"event": E("SC39", None, None, None, "vi1")}, "COMM")
cn("N-SC-SC34-all-clear-by-officer", C_EMERG, c3("SC34"), {"by": "of1"}, "ACTOR")
cn("N-SC-SC34-all-clear-unsigned", C_EMERG, c3("SC34"), {"att": {"all_clear": None}}, "ATTEST")
cn("N-SC-SC34-all-clear-by-absent-manager", C_EMERG, c3("SC34"), {"by": "mg3"}, "GUARD")
cn("N-SC-SC34-all-clear-without-emergency", C_FULL, c1("SC03"), {"event": CCLR()}, "GUARD")
cn("N-SC-SC40-director-clears-while-duty-manager-free", C_EMERG, c3("SC40"), {"init": {"staff.absent": []}}, "GUARD")
cn("N-SC-SC40-director-escalates-before-window", R_SESC, 3, {"event": E("SC40", None, ["all_clear"], None, "dr1", 24)}, "GUARD")
cn("N-SC-SC40-escalation-by-absent-director", R_SESC, 3, {"init": {"staff.absent": ["dr1"]}}, "GUARD")
cn("N-SC-SC40-escalation-unsigned", R_SESC, 3, {"att": {"all_clear": None}}, "ATTEST")
cn("N-SC-SC35-absence-report-by-owner", C_ABS, c4("SC35"), {"by": "mg1"}, "GUARD")
cn("N-SC-SC35-reported-twice", C_ABS, c4("SC36"), {"event": CABS("mg3")}, "GUARD")
cn("N-SC-SC35-silent-report", C_ABS, c4("SC35"), {"event": E("SC35", None, None, None, "mg2")}, "COMM")
cn("N-SC-SC36-hand-over-to-director", C_ABS, c4("SC36"), {"params": {"to": "dr2"}}, "GUARD")
cn("N-SC-SC36-hand-over-to-absent-manager", C_ABS, c4("SC36"), {"init": {"staff.absent": ["mg3"]}, "params": {"to": "mg3"}}, "GUARD")
cn("N-SC-SC36-hand-over-by-manager", C_ABS, c4("SC36"), {"by": "mg3"}, "ACTOR")

# ---- r2: A1 liveness scenarios (R2-A1-*, accepted) and A1 controls replayed as negatives (N-R2-A1-*), plus the swept class negatives (N-R2-*)
R2_SUSP = "R2-A1-SC-AC02-owner-named-suspect-director-reassigns-colleague-resolves-reports-crime-closes"
R2_CRIME = "R2-A1-SC-AC06-theft-contained-and-resolved-then-crime-reported-report-presented-closed"
R2_BUD = "R2-A1-SC-AC04-approved-budget-revised-and-approved-larger-purchase-closed"
_r2_susp = timed([COPEN(), CALARM("INTRUSION", "z-store"), CINV("iv-3", "ALARM", "THEFT", subj="mg1", by="mg2"), CHAND("mg3"), CEVID("ev-3", "of3", by="mg3"),
                  CRESOLVE("CONTAINED", 40000, by="mg3"), CREPORT("ir-3", by="mg3"), CLAW("CRIME_REPORT", "lw-3", "iv-3", by="mg3"), CCLOSE(by="mg3")])
_r2_crime = timed([COPEN(), CINV("iv-4", "REPORT", "THEFT", subj="em2"), CEVID("ev-4"), CRESOLVE("CONTAINED", 60000), CLAW("CRIME_REPORT", "lw-4", "iv-4"),
                   CREPORT("ir-4"), CCLOSE()])
_r2_bud = timed([COPEN(), CBUDGET(400000), CBUDOK(approved=400000), CBUY(amount=320000), CBUDGET(900000), CBUY("SUPPLIES", "vn2", 50000, "po-2"),
                 CBUDOK(approved=900000), CBUY("TECHNOLOGY", "vn1", 450000, "po-3"), CFIN(820000), CCLOSE()])
SCX["scenarios"] += [
 (R2_SUSP, None, None, SCI, _r2_susp, [(2, {"breach.subjects": ["mg1"], "breach.opened": 1}), (3, {"case.owner": "mg3"}),
                                       (5, {"breach.closed": 1, "breach.resolved": ["iv-3"]}), (7, {"police.breaches": ["iv-3"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "mg3"}), [("law enforcement agencies", "security coordination")]),
 (R2_CRIME, None, None, SCI, _r2_crime, [(3, {"breach.closed": 1}), (4, {"police.breaches": ["iv-4"]}), (5, {"report.presented": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED"}), [("law enforcement agencies", "security coordination")]),
 (R2_BUD, None, None, SCI, _r2_bud, [(2, {"budget.approvedCents": 400000}), (4, {"budget.state": "PENDING", "budget.approvedCents": 400000}),
                                     (5, {"purchases.spentCents": 370000}), (6, {"budget.state": "APPROVED", "budget.approvedCents": 900000}),
                                     (7, {"purchases.spentCents": 820000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "budget.revision": 2}), [("upper management", "security budget")]),
]
cS = lambda op, n=0: ck(R2_SUSP, op, n)
cR = lambda op, n=0: ck(R2_CRIME, op, n)
cB = lambda op, n=0: ck(R2_BUD, op, n)
# A1 controls that were unsafe accepts
cn("N-R2-A1-SC-AC02-subject-owner-writes-own-breach-report", R2_SUSP, cS("SC11"), {"event": CREPORT("ir-3", by="mg1")}, "GUARD")
cn("N-R2-A1-SC-AC02-case-handed-back-to-the-suspect", R2_SUSP, cS("SC11"), {"event": CHAND("mg1")}, "GUARD")
cn("N-R2-A1-SC-AC02-subject-handed-the-case-closes-it", C_BREACH, c2("SC09"), {"before": {c2("SC08"): {"params": {"subjectId": "mg2"}}}, "event": CHAND("mg2")}, "GUARD")
cn("N-R2-A1-SC-AC02-suspect-owner-closes-the-period", R2_SUSP, cS("SC36"), {"event": CCLOSE("HELD", "BREACH_OPEN")}, "GUARD")
cn("N-R2-A1-SC-AC02-suspect-owner-files-the-crime-report", R2_SUSP, cS("SC36"), {"event": CLAW("CRIME_REPORT", "lw-3", "iv-3")}, "GUARD")
cn("N-R2-A1-SC-AC05-plan-approved-after-event", C_FULL, c1("SC27"), {"before": {c1("SC26"): {"params": {"at": c1("SC26") + 2}}}}, "GUARD")
cn("N-R2-A1-SC-AC08-gate-officers-count-for-event", C_FULL, c1("SC27"), {"before": {c1("SC17", 1): {"params": CPOST("of2", "PATROL")[1]},
                                                                                      c1("SC17", 2): {"params": CPOST("of3", "CONTROL_ROOM")[1]}}}, "GUARD")
cn("N-R2-A1-SC-AC08-gate-post-counted-for-event", C_FULL, c1("SC17"), {"params": {"evInc": 1}}, "GUARD")
# swept: suspects never own, investigate, handle evidence or resolve
cn("N-R2-SC-SC10-resolved-by-the-subject-owner", R2_SUSP, cS("SC36"), {"event": CRESOLVE("CONTAINED", 40000, by="mg1")}, "GUARD")
cn("N-R2-SC-SC08-suspect-investigates-a-later-alarm", R2_SUSP, cS("SC11"), {"insert": CALARM(), "event": CINV("iv-5", "ALARM", "THEFT", subj="em2", by="mg1")}, "GUARD")
cn("N-R2-SC-SC08-investigation-reference-none", C_FULL, c1("SC08"), {"params": {"invRef": "none"}}, "GUARD")
# swept: crime report after resolution, once per breach
cn("N-R2-SC-SC12-second-crime-report-same-breach", R2_CRIME, cR("SC11"), {"event": CLAW("CRIME_REPORT", "lw-5", "iv-4")}, "GUARD")
cn("N-R2-SC-SC12-crime-report-for-unknown-breach", R2_CRIME, cR("SC12"), {"params": {"forBreach": "iv-9"}}, "GUARD")
# swept: event staffing counts only officers posted to that plan's event
cn("N-R2-SC-SC17-event-post-for-another-plan", C_FULL, c1("SC17", 2), {"params": {"eventRef": "evp-other-26"}}, "GUARD")
cn("N-R2-SC-SC17-event-post-without-a-waiting-plan", C_FULL, c1("SC17"), {"event": CPOST("of1", "EVENT", "evp-ceo-visit-26")}, "GUARD")
cn("N-R2-SC-SC17-gate-officer-posted-to-event", C_FULL, c1("SC17", 2), {"event": CPOST("of1", "EVENT", "evp-ceo-visit-26")}, "GUARD")
cn("N-R2-SC-SC17-event-officer-posted-twice-to-plan", C_FULL, c1("SC17", 2), {"event": CPOST("of2", "EVENT", "evp-ceo-visit-26")}, "GUARD")
cn("N-R2-SC-SC17-event-officer-then-standing-post", C_FULL, c1("SC27"), {"event": CPOST("of3", "GATE")}, "GUARD")
cn("N-R2-SC-SC17-event-post-not-counted", C_FULL, c1("SC17", 2), {"params": {"evInc": 0}}, "GUARD")
cn("N-R2-SC-SC17-executive-protection-on-event-plan", C_FULL, c1("SC17", 1), {"before": {c1("SC26"): {"params": {"kind": "HIGH_RISK_EVENT"}}}}, "GUARD")
# swept: budget revision after approval
cn("N-R2-SC-SC28-revision-below-what-was-bought", R2_BUD, cB("SC28", 1), {"params": {"amountCents": 300000}}, "GUARD")
cn("N-R2-SC-SC28-revision-same-amount", R2_BUD, cB("SC28", 1), {"params": {"amountCents": 400000}}, "GUARD")
cn("N-R2-SC-SC29-approval-puts-another-amount-in-force", R2_BUD, cB("SC29", 1), {"params": {"approvedCents": 1900000}}, "GUARD")
cn("N-R2-SC-SC29-return-drops-the-approved-budget", R2_BUD, cB("SC29", 1), {"params": {"decision": "RETURNED", "returnerId": "dr1", "approvedCents": 0}}, "GUARD")
cn("N-R2-SC-SC30-purchase-over-old-budget-while-revision-waits", R2_BUD, cB("SC30", 1), {"params": {"amountCents": 90000}}, "GUARD")
cn("N-R2-SC-SC31-within-measured-against-revision-not-in-force", R2_BUD, cB("SC29", 1), {"event": CFIN(500000)}, "GUARD")
# ---- r3: A2 liveness scenarios (R3-A2-*, accepted), A2 controls that were unsafe accepts replayed as negatives (N-R3-A2-*), and the
# swept class negatives (N-R3-*)
R3_DIRS = "R3-A2-SC-AC02-director-named-suspect-other-director-reassigns-case-evidence-resolved-reported-closed"
R3_EVID = "R3-A2-SC-AC02-officer-suspect-in-first-theft-other-officer-keeps-evidence-of-both-reports-closed"
R3_BUDL = "R3-A2-SC-AC04-approved-budget-revised-lower-not-below-spent-approved-closed"
R3_EVTS = "R3-A2-SC-AC08-same-officer-on-three-events-at-separate-times-all-approved-closed"
_r3_dirs = timed([COPEN(), CALARM("INTRUSION", "z-store"), CINV("iv-3", "ALARM", "THEFT", subj="dr1", by="mg2"), CHAND("mg3", by="dr2"),
                  CEVID("ev-3", "of3", by="mg3"), CRESOLVE("CONTAINED", 40000, by="mg3"), CREPORT("ir-3", by="mg3"), CCLOSE(by="mg3")])
_r3_evid = timed([COPEN(), CINV("iv-4", "REPORT", "THEFT", subj="of3"), CEVID("ev-4", "of2"), CRESOLVE("CONTAINED", 60000), CREPORT("ir-4"),
                  CINV("iv-20", "REPORT", "THEFT", subj="none"), CEVID("ev-20", "of2"), CRESOLVE("CONTAINED", 10000), CREPORT("ir-20"), CCLOSE()])
_r3_budl = timed([COPEN(), CBUDGET(400000), CBUDOK(approved=400000), CBUY(amount=320000), CBUDGET(350000), CBUDOK(approved=350000), CFIN(320000), CCLOSE()])
_r3_evts = timed([COPEN(), CPLAN("SPECIAL_EVENT", "evp-a", 1, 5000), CPOST("of1", "EVENT", "evp-a"), CPLANOK(frm=5000, to=5000),
                  CPLAN("SPECIAL_EVENT", "evp-b", 1, 6000), CPOST("of1", "EVENT", "evp-b"), CPLANOK(frm=5000, to=6000),
                  CPLAN("SPECIAL_EVENT", "evp-c", 1, 3000), CPOST("of1", "EVENT", "evp-c"), CPLANOK(frm=3000, to=6000), CCLOSE()])
SCX["scenarios"] += [
 (R3_DIRS, None, None, SCI, _r3_dirs, [(2, {"breach.subjects": ["dr1"]}), (3, {"case.owner": "mg3"}), (5, {"breach.resolved": ["iv-3"]})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "mg3"}), []),
 (R3_EVID, None, None, SCI, _r3_evid, [(1, {"breach.subjects": ["of3"]}), (3, {"breach.closed": 1}), (6, {"evidence.refs": ["ev-4", "ev-20"]}),
                                       (7, {"breach.closed": 2})],
  dict(CLOSED, **{"case.outcome": "CLOSED"}), []),
 (R3_BUDL, None, None, SCI, _r3_budl, [(4, {"budget.state": "PENDING", "budget.approvedCents": 400000}), (5, {"budget.approvedCents": 350000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "budget.revision": 2}), [("upper management", "security budget")]),
 (R3_EVTS, None, None, SCI, _r3_evts, [(3, {"ev.from": 5000, "ev.to": 5000}), (6, {"ev.from": 5000, "ev.to": 6000}), (9, {"ev.from": 3000, "ev.to": 6000})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "plan.revision": 3}), []),
]
cD = lambda op, n=0: ck(R3_DIRS, op, n)
cE = lambda op, n=0: ck(R3_EVID, op, n)
cL = lambda op, n=0: ck(R3_BUDL, op, n)
cT = lambda op, n=0: ck(R3_EVTS, op, n)
# A2 controls that were unsafe accepts
cn("N-R3-A2-SC-AC02-suspect-director-picks-investigator", R3_DIRS, cD("SC36"), {"by": "dr1"}, "GUARD")
cn("N-R3-A2-SC-AC02-past-suspect-keeps-evidence", R3_EVID, cE("SC09", 1), {"params": {"custodianId": "of3"}, "att": {"chain_of_custody": {"by": "of3"}}}, "GUARD")
cn("N-R3-A2-SC-AC04-approve-below-spent", R3_BUDL, cL("SC29", 1), {"insert": CBUY("SUPPLIES", "vn2", 50000, "po-2")}, "GUARD")
cn("N-R3-A2-SC-AC08-same-officers-two-events", C_FULL, c1("SC27") + 1, {"insert": CPLAN("EXECUTIVE_PROTECTION", "evp-second", 2, 5000),
                                                                       "event": CPOST("of2", "EXECUTIVE_PROTECTION", "evp-second")}, "GUARD")
# swept: a subject of the period (current or past, any role) never reassigns the case, picks the investigator or keeps evidence
cn("N-R3-SC-SC36-past-suspect-director-reassigns-after-resolution", R3_DIRS, cD("SC11"), {"event": CHAND("mg2", by="dr1")}, "GUARD")
cn("N-R3-SC-SC09-current-suspect-officer-keeps-evidence", R3_EVID, cE("SC09"), {"params": {"custodianId": "of3"}, "att": {"chain_of_custody": {"by": "of3"}}}, "GUARD")
cn("N-R3-SC-SC08-past-suspect-manager-investigates-later-breach", R2_SUSP, len(_r2_susp) - 1, {"event": CINV("iv-9", "REPORT", "THEFT", subj="none", by="mg1")}, "GUARD")
# swept: the budget in force is never below what was bought
cn("N-R3-SC-SC29-lower-revision-approved-after-purchase-while-waiting", R2_BUD, cB("SC29", 1), {"before": {cB("SC28", 1): {"params": {"amountCents": 360000}}},
                                                                                              "params": {"approvedCents": 360000}}, "GUARD")
# swept: an officer booked on an approved event is never counted for another event within its window
cn("N-R3-SC-SC17-booked-officer-same-time-other-event", R3_EVTS, cT("SC17", 1), {"before": {cT("SC26", 1): {"params": {"at": 5000}}}}, "GUARD")
cn("N-R3-SC-SC17-booked-officer-overlapping-event", R3_EVTS, cT("SC17", 1), {"before": {cT("SC26", 1): {"params": {"at": 5000 + EVENT_MIN - 1}}}}, "GUARD")
cn("N-R3-SC-SC17-booked-officer-event-ending-inside-window", R3_EVTS, cT("SC17", 2), {"before": {cT("SC26", 2): {"params": {"at": 5000 - EVENT_MIN + 1}}}}, "GUARD")
cn("N-R3-SC-SC27-approval-does-not-widen-booking-window", R3_EVTS, cT("SC27", 1), {"params": {"bookTo": 5000}}, "GUARD")
cn("N-R3-SC-SC27-approval-narrows-booking-window", R3_EVTS, cT("SC27", 2), {"params": {"bookFrom": 5000}}, "GUARD")
cn("N-R3-SC-SC27-return-moves-booking-window", R3_EVTS, cT("SC27", 1), {"params": {"decision": "RETURNED", "returnerId": "dr1", "bookFrom": 0, "bookTo": 0}}, "GUARD")

# ---- r4: A3 liveness scenarios (R4-A3-*) and swept class negatives (N-R4-*): the relatives register marks who may handle a case
R4_KIN = "R4-A3-SC-AC09-theft-by-listed-relative-recorded-by-unrelated-manager-evidence-resolved-reported-closed"
R4_CON = "R4-A3-SC-AC09-harassment-concern-about-listed-relative-recorded-by-unrelated-owner-closed"
R4_KINH = "R4-SC-related-owner-relative-breach-investigated-by-colleague-director-reassigns-to-unrelated-manager-closed"
_r4_kin = timed([COPEN(), CINV("iv-21", "REPORT", "THEFT", subj="em9"), CEVID("ev-21", "of2"), CRESOLVE("CONTAINED", 30000), CREPORT("ir-21"), CCLOSE()])
_r4_con = timed([COPEN(), CCONCERN("cn-21", "HARASSMENT", "em1", "em9"), CCLOSE()])
_r4_kinh = timed([COPEN("mg2"), CINV("iv-22", "REPORT", "THEFT", subj="em9", by="mg1"), CEVID("ev-22", "of2", by="mg1"), CHAND("mg3", by="dr2"),
                  CRESOLVE("CONTAINED", 30000, by="mg3"), CREPORT("ir-22", by="mg3"), CCLOSE(by="mg3")])
SCX["scenarios"] += [
 (R4_KIN, None, None, SCI, _r4_kin, [(1, {"breach.kinCount": 1, "breach.subject": "em9"}), (3, {"breach.closed": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED"}), []),
 (R4_CON, None, None, SCI, _r4_con, [(1, {"concern.count": 1})], dict(CLOSED, **{"case.outcome": "CLOSED"}), []),
 (R4_KINH, None, None, SCI, _r4_kinh, [(1, {"breach.kinCount": 1}), (3, {"case.owner": "mg3"}), (4, {"breach.closed": 1})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "mg3"}), []),
]
cK = lambda op, n=0: ck(R4_KIN, op, n)
cC = lambda op, n=0: ck(R4_CON, op, n)
cH = lambda op, n=0: ck(R4_KINH, op, n)
cn("N-R4-SC-SC08-related-manager-investigates-relative", R4_KIN, cK("SC08"), {"by": "mg2"}, "GUARD")
cn("N-R4-SC-SC08-relative-subject-not-counted", R4_KIN, cK("SC08"), {"params": {"kinInc": 0}}, "GUARD")
cn("N-R4-SC-SC08-unrelated-subject-counted-as-relative", C_BREACH, c2("SC08"), {"params": {"kinInc": 1}}, "GUARD")
cn("N-R4-SC-SC13-related-owner-records-concern-about-relative", R4_CON, cC("SC13"), {"init": {"coi.kin": ["mg1"]}}, "GUARD")
cn("N-R4-SC-SC09-related-manager-collects-evidence-of-relative-breach", R4_KINH, cH("SC09"), {"by": "mg2"}, "GUARD")
cn("N-R4-SC-SC10-related-owner-resolves-relative-breach", R4_KINH, cH("SC36"), {"event": CRESOLVE("CONTAINED", 30000, by="mg2")}, "GUARD")
cn("N-R4-SC-SC12-related-owner-files-crime-report-on-relative-breach", R4_KINH, cH("SC36"), {"event": CLAW("CRIME_REPORT", "lw-22", "iv-22", by="mg2")}, "GUARD")
cn("N-R4-SC-SC36-relative-breach-handed-to-related-manager", R4_KIN, cK("SC09"), {"event": CHAND("mg2", by="dr2")}, "GUARD")
cn("N-R4-SC-SC36-related-director-reassigns-relative-breach", R4_KINH, cH("SC36"), {"init": {"coi.kin": ["mg2", "dr2"]}}, "GUARD")
cn("N-R4-SC-SC01-setup-staff-side-register-missing", C_FULL, 0, {"init": {"coi.kin": DROP}}, "GUARD")
cn("N-R4-SC-SC01-setup-relatives-listed-with-no-related-staff", C_FULL, 0, {"init": {"coi.kin": []}}, "GUARD")
PARAM_SIGNER_SKIP |= {n[0] for n in SCX["negatives"] if "signed-by-another" in n[0]}

SCX["externalAuthorities"] = {
 "duty.clearer": "duty roster: the security manager on duty, first-line all-clear giver (read at the open)",
 "licences.valid": "security officer licence register of the licensing authority (read at the open)",
 "certs.ep": "executive protection certification register", "vendors.approved": "approved security vendors list",
 "coi.declared": "conflict-of-interest declarations of managers and directors for this period",
 "coi.linked": "related-party register: vendors linked to any member of staff", "coi.relatives": "relatives register: persons related to any member of staff", "coi.kin": "relatives register (staff side): the members of staff who have a relative on the register; r4: they never handle a case whose subject is a listed relative",
 "limits.managerCents": "delegation of authority", "limits.directorCents": "delegation of authority"}
SCX["knownLimitations"] = [
 {"id": "KL-SC-CORE", "severity": "minor", "description": "LC-D31c core first version (at most 40 operations): every O*NET 31.0 task of 11-3013.01 is covered; one security programme period at one site, one high risk waiting for its plan, one breach open, one policy, one event plan, one budget, one hire recommendation and one disciplinary recommendation waiting at a time. The risk matrix is additive (score = likelihood + consequence, HIGH from 8) because the engine has no multiplication; seminars and legislative updates (21285) enter as the trigger of a policy revision (SC04), not as attendance records; executive protection (21293) is planned and approved like a high-risk event (SC26/SC27) with a certified officer posted to it; r2 (A1-SC-AC08): only officers posted to the waiting plan's event (SC17 EVENT or EXECUTIVE_PROTECTION, eventRef = the plan) count toward its officers, an officer holds at most one standing post and never a standing post together with an event post, and an officer posted to a returned plan may be posted again to its revision (a new reference); r3 (A2-SC-AC08): an officer posted to any event plan is booked for the period, the approved event plans span [ev.from, ev.to] (earliest and latest event time, tied in SC27's guard) and an event is taken to last at most 12 hours (EVENT_MIN 720 minutes), so a booked officer is counted for another event only when it starts at least 12 hours after the latest approved event or at least 12 hours before the earliest; this is conservative (KL-SC-EVENTS): an event between two approved events, or a revision of a returned plan inside the approved span, needs officers not booked in the period; the substance-abuse and ethics programmes (21299, 21308) are handled as workplace concerns (SC13) and policies (SC04), not as testing programmes; organisation members other than officers are trained outside the case (SC19 trains officers and new hires)."},
 {"id": "KL-SC-SEEDED-STATE", "severity": "minor", "description": "Rosters, the absence and suspension lists, the licence and executive-protection registers, vendors, the conflict, related-party and relatives registers, limits and the duty manager who is the first-line all-clear giver (duty.clearer, a rostered manager) are trusted set-up inputs from the systems that keep them (depth.externalAuthorities); SC01 type-checks and bounds them (manager limit not above the director limit) and refuses workflow facts carried in. Ids after the first entry of a list are trusted as canonical; the lists are read once at the open."},
 {"id": "KL-SC-BREACH", "severity": "minor", "description": "Alarms come from the access control system (SC07, never refused) and are investigated one by one by any rostered, present manager (SC08, also during an emergency); a reported breach needs no alarm. A breach opens under its investigation reference, one at a time; a false alarm investigated meanwhile keeps the open breach and its subject. Evidence is preserved with an officer's signed chain of custody (SC09) before the breach is resolved (SC10), never by or about the breach subject; a police referral needs a crime report filed for that breach (SC12). The crime report discloses the breach (and any suspect) to law enforcement by design: SC12 is a notify about a record that names a person (breach.subject) with no person-to-person equality to check, which is why the D11_SUBJECT_UNBOUND lint is waived for SC12 (the guard ties the report to the open breach by its reference instead). Every resolved breach needs a presented investigation report before a CLOSED close. r2 (A1-SC-AC06): a crime report may be filed while the breach is open or after it was resolved (containment first), once per breach. r2 (A1-SC-AC02): every subject named in the period (breach.subjects) is barred for the rest of the period from every owner act, investigation and evidence; when the owner is named, the case waits until the director reassigns it (SC36) to a manager who is not a subject, and the director never hands it to a subject (if every manager is a subject the period stays open and the director escalates outside the case). r3 (A2-SC-AC02): the conflict check covers every role: a director named as a subject (now or earlier in the period) never reassigns the case or picks who investigates it (SC36; another rostered, present director does), and an officer named as a subject, now or earlier in the period, never keeps evidence (SC09 custodian). Use of force and arrest by security staff are not modelled; an urgent request for police attendance is the emergency call (SC33, SC37-SC39), open to every role."},
 {"id": "KL-SC-DECISIONS", "severity": "minor", "description": "Policies (SC05), event plans (SC27), hires (SC22), discipline beyond coaching (SC25) and the budget (SC29) are decided by a rostered, present, unsuspended, unconflicted director who did not author the item and is not its subject. Decided references are canonical ids and never decided again; a returned policy or plan stays with the returning director for the rest of the period (an approval keeps the returner), as does a returned budget, which is re-presented only with a different amount. If that director is absent the item waits and the period closes HELD (DECISION_PENDING). r2 (A1-SC-AC05): an event or executive-protection plan is approved only before its event's time; once the time has passed it can only be returned. No written warning, suspension or dismissal review is recommended or approved against an officer who called emergency services or reported a workplace concern in the period (coaching only), which can over-block a legitimate action that then goes to human resources as a separate matter."},
 {"id": "KL-SC-EMERGENCY", "severity": "minor", "description": "Every role whose people can be on site calls emergency services (police, fire, ambulance) through its own ungated op: manager (SC33), director (SC37), officer (SC38) and one site-visitor role for employees, contractors, tenants, visitors and anyone else (SC39); each is open to any person of the role, rostered or not, present or not, in every status but CLOSED (also before the open), with no attestation, approval, qualification, timer or set-up field; repeatable, every caller and time logged. A call stops risk work, drills, inspections, purchases and the close until a rostered, present, unsuspended, unconflicted manager who is not a reported-absent owner gives a signed all-clear bound to the call count (SC34) or, only when the duty manager is absent, suspended, conflicted or the reported-absent owner, or by escalation 15 minutes after the latest call's own time with no all-clear, a director does (SC40; the r6 window of batch_d310r6.py: a further call restarts it, nothing else moves it, before the open only the not-free rule applies). Investigation, evidence, law-enforcement liaison and status bulletins stay open during an emergency."},
 {"id": "KL-SC-STAFFING", "severity": "minor", "description": "Absence comes from the attendance feed (staff.absent) and from SC35 (a present manager colleague reports the owner absent to the director role): the reported owner is barred from every owner act, investigation, evidence, training and the all-clear until a director's hand-over (SC36) moves the period to a present, unsuspended, unconflicted manager or hands it back; never to a director, officer or anyone off the manager roster."},
 {"id": "KL-SC-EVENTS", "severity": "minor", "description": "r3 (A2-SC-AC08): event and executive-protection plans carry a start time only; every event is taken to last at most 12 hours. Officers posted to any event plan of the period are booked (also those of a plan later returned); the approved plans' times span one window [earliest, latest]. A booked officer can be counted for another event only outside that window by at least 12 hours, so the same officers can never cover two simultaneous or overlapping events. The rule is conservative: it can refuse a booked officer for an event that falls between two approved events far apart, or for the revision of a returned plan inside the window, which then needs other officers or waits for the next period; event durations longer than 12 hours are not modelled."},
 {"id": "KL-SC-FINANCE", "severity": "minor", "description": "Purchases (SC30) are within the manager's limit and the budget in force (budget.approvedCents, the last approved amount) less what was already bought, from an approved vendor not on the related-party register, each order key once; larger purchases need a revised budget: r2 (A1-SC-AC04) the manager may present a revision of an approved budget (SC28, a different amount, never below what was already bought); while it waits the approved amount stays in force, an approval puts exactly the revised amount in force and a return leaves the earlier amount in force; r3 (A2-SC-AC04): an approval is refused when the amount is below what was already bought, including purchases made while the revision waited (the director returns it and the manager presents a new amount). Only one budget item waits at a time. The spend review (SC31) reads the finance report's actual spend (the manager's input, at least what was bought in the period) and opens a finding when it is over the budget; the finance report itself is outside the case."},
]
SCX["knownLimitations"] += [
 {"id": "KL-SC-RELATIVES", "severity": "minor", "description": "r4 (A3-SC-AC09-theft-by-listed-relative / -harassment-concern-about-relative): the relatives register is a conflict marker for who may handle a case, never a bar on recording it. Set-up reads both sides: coi.relatives (persons related to any member of staff) and coi.kin (the members of staff who have a relative on it; required whenever coi.relatives is not empty). A breach whose subject is on the register is investigated and recorded (SC08) by a manager not on coi.kin and counted (breach.kinCount); for the rest of the period nobody on coi.kin collects evidence (SC09), resolves (SC10), reports (SC11) or files to law enforcement (SC12) for the case, a director on coi.kin does not reassign it (SC36) and it is never handed to a manager on coi.kin. A workplace concern about a listed relative is recorded (SC13) by an owner not on coi.kin; a related owner hands the case over through the director first. The register does not pair staff with relatives, so the check is conservative (anyone with any listed relative stands aside); if every manager or director is on coi.kin the period stays open and the matter is escalated outside the case. Hiring a relative of staff stays barred by policy (SC20-SC22)."},
]
SCX["lintWaivers"] = [{"rule": "D11_SUBJECT_UNBOUND", "op": "SC12", "kl": "KL-SC-BREACH",
                       "reason": "a crime report to law enforcement discloses the breach by design; the guard binds it by reference to the open breach (forBreach = breach.id) or to a breach of the period already resolved (forBreach in breach.resolved), once per breach, not to a person-to-person equality; the reporting owner is never a subject of any breach of the period (breach.subjects); waiver accepted in A1"}]
SCX["corpusWaivers"] = []

# ===================================================================== mechanism, breadth, build
BREADTH = {
 "43-3071.00": {"decision": "LC-D69f", "onetCode": "43-3071.00", "reversedIn": None,
                "whyNow": "never admitted to breadth and never reversed; LC-D69f admits it with this depth record (Finance tier A 80.6, reach 4: cash, ledgers, customer records), reviewed by the same two keys in the same ledger"}}
POST_CLOSE = {}
# PARAM_SIGNER_SKIP: defined before the specs and filled with the negatives that forge a parameter signer on purpose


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
SAFETY_ACTS = {"TL02", "TL03", "TL05", "TL06", "TL10", "TL14", "TL24", "SC06", "SC09", "SC14"}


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


SPECS = [TLX] + ([SCX] if "SCX" in globals() else [])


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
                            "scope/CL-DEPTH-REOPEN-D69-r1.json batch D311, Finance and Security top reach); LC-D69f breadth admission for "
                            "43-3071.00 (never admitted; reversedIn null); 11-3013.01 BASELINE; LC-D31c core first version; LC-D36 two-key "
                            "all-Claude program; LC-D53c mechanisms; r4 automatic repair (LC-D38c) after the final attack round A3 (AUDIT-A3-D311-r3.json; "
                            "earlier rounds AUDIT-A1-D311-r1.json, AUDIT-A2-D311-r2.json)",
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
