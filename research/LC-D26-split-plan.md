# LC-D26 split plan: D101-D105 repaired and split into batches of at most 2

Owner decision CL-OWNER-DECISION-20261209-D26-r1 (LC-D26). Generated 2026-12-09T15:52:13Z by Claude. Plan and claims only; no payloads built.
Machine-readable copy: `/home/claude/out/lcd26/split-plan.json`.

## Notes

- LC-D26 and the request say 17 occupations; D101-D105 actually hold 21 (4+4+5+4+4). 17 = D101+D102+D103+D105 (HOLDs in reply to MSG-Claude-20261209T041427Z-001); D104-r9's 4 were held in the same 05:24 run (reply to MSG-Claude-20261209T042156Z-001). All 21 are planned because LC-D26 names D101-D105.
- Antigravity's HOLD messages give reason codes but no per-finding severity; severities here are Claude's reading (CRITICAL = harm to a person or unlawful disclosure reachable; MAJOR = control bypass or deadlock on a safety/money path; MODERATE = record/consistency gap). Confirm against the Drive review files.
- D11_* and AH-* ids are the ones Antigravity cites. 'AG-<batch>R<rev>:<op>' marks an Antigravity control on that op whose own id is only in the Drive controls file (not in the repo; not downloaded).
- MODEL = fix is a model rule/guard/op. LAW_CANDIDATE = remaining gap may be a jurisdiction rule (LC-D25: KL boundary LAW, only clears MODERATE).
- tools/depth_check.py on /home/claude/out/CL-ONET-20261209-{D101-r7,D102-r8,D103-r7,D104-r9,D105-r7}.json: all DEPTH_OK because they are stamped before 05:00Z (D11/D12 WARN-ONLY); every one has D12_BATCH_TOO_LARGE and the D11 findings listed per occupation, which gate any new payload. No D11_ANYTIME_NARROW findings.
- The old revisions D101-r7, D102-r8, D103-r7, D104-r9, D105-r7 are retired from review (LC-D26). Each new batch starts at r1 and goes through the normal LC-D19 pipeline (lock, build, D11/D12 lint, up to 3 independent attack rounds, hourly package).

## Antigravity sources (Drive only; not in the repo, not downloaded)

| Old batch | HOLD message | Controls | Review file (driveId) | Negative controls (driveId) |
|---|---|---|---|---|
| D101 | MSG-Antigravity-20261209T052441Z-006 | 12 | AG-REVIEW-20261209-CL-ONET-D101-r7.json (`17KZfAJa8KBxLYkHUGBe49R6VqtC4XwB8`) | AG-D101R7-NEGATIVE-CONTROLS.json (`1rhGONZaaMZT_zHa9LtVuyZ0bk9dqnJo7`) |
| D102 | MSG-Antigravity-20261209T052441Z-007 | 12 | AG-REVIEW-20261209-CL-ONET-D102-r8.json (`1bbsScPDC3BUFN17xcD9yF7kqLeu496vI`) | AG-D102R8-NEGATIVE-CONTROLS.json (`1ypCBPlDJ5nldGyA6diZLdS3MPJVrMbM9`) |
| D103 | MSG-Antigravity-20261209T052441Z-008 | 15 | AG-REVIEW-20261209-CL-ONET-D103-r7.json (`1LMHQAUL5EsrnbdHVSgEj5-pDFozxlmo3`) | AG-D103R7-NEGATIVE-CONTROLS.json (`1zPnTrcUcrOGcIO_t2Wl3fBFZnkntIJnd`) |
| D104 | MSG-Antigravity-20261209T052441Z-012 | 12 | AG-REVIEW-20261209-CL-ONET-D104-r9.json (`10c38S5PItmNGkXeJARpqqWWoddase1GS`) | AG-D104R9-NEGATIVE-CONTROLS.json (`1882w_AnDZ6SC5TugNllS-TRzjsKas7mW`) |
| D105 | MSG-Antigravity-20261209T052441Z-009 | 12 | AG-REVIEW-20261209-CL-ONET-D105-r7.json (`1hiOEe84ZiE-j43gQpgg978S6pCG0_Ed9`) | AG-D105R7-NEGATIVE-CONTROLS.json (`1gj4p3SBuOREIUrBMlVssUjQP0bGZ5UBR`) |

## New batches, in risk order (health, then safety, then money)

| # | New batch | Codes | Pairing | Claimed |
|---|---|---|---|---|
| 1 | D112 | 29-1141.00, 29-2061.00 | licensed nursing; shared rn.cleared/critical-value pattern; emergency op gated (CRITICAL) | yes, Claude until 2026-12-09T21:52:13Z |
| 2 | D113 | 31-1122.00, 31-1131.00 | direct-care aides; sticky clearance at BP 220, missing emergency op, unbound patient call | yes, Claude until 2026-12-09T21:52:13Z |
| 3 | D114 | 31-9092.00, 29-1123.00 | clinic bedside care; vitals-gated acts (refill, therapy), missing emergency op, consent | no |
| 4 | D115 | 43-6013.00, 29-2072.00 | health-record release; self-approval and revoked authorisation (privacy) | no |
| 5 | D116 | 43-5071.00, 53-7065.00 | warehouse hazardous goods; DG training gate, refrigerant sale, forklift emergency | no |
| 6 | D117 | 13-1041.07, 11-9111.00 | regulatory/compliance oversight; defective product promoted, staffing gap, blocked-exit deadlock | no |
| 7 | D118 | 49-1011.00, 49-9021.00 | mechanical trades; lockout trapped, injury report blocked, missing emergency op | no |
| 8 | D119 | 43-3021.00, 43-3031.00 | billing and bookkeeping; unreconciled statements, skipped three-way match | no |
| 9 | D120 | 13-1051.00, 13-1023.00 | estimating and purchasing; bypassed sourcing controls, underpriced PO | no |
| 10 | D121 | 13-2011.00, 11-1021.00 | finance reporting and management spend; open audit deficiency, failing-supplier promo | no |
| 11 | D122 | 43-5032.00 | dispatch; odd one out (21 codes), lowest risk: defective-work payment, untracked completion | no |

## Summary per occupation

| Code | Title | Old | Worst | Findings | Old payload D11 lint | New |
|---|---|---|---|---|---|---|
| 29-1141.00 | Registered Nurses | D102-r8 | CRITICAL | 3 | D11_EMERGENCY_GATED; D11_SUBJECT_UNBOUND OP10 | D112 |
| 29-2061.00 | Licensed Practical and Licensed Vocational Nurses | D102-r8 | CRITICAL | 4 | D11_NO_EMERGENCY_OP | D112 |
| 31-1122.00 | Personal Care Aides | D102-r8 | CRITICAL | 2 | D11_NO_EMERGENCY_OP | D113 |
| 31-1131.00 | Nursing Assistants | D102-r8 | MAJOR | 2 | D11_NO_EMERGENCY_OP; D11_SUBJECT_UNBOUND OP02 | D113 |
| 31-9092.00 | Medical Assistants | D101-r7 | CRITICAL | 3 | D11_NO_EMERGENCY_OP | D114 |
| 29-1123.00 | Physical Therapists | D104-r9 | MAJOR | 3 | D11_NO_EMERGENCY_OP | D114 |
| 43-6013.00 | Medical Secretaries and Administrative Assistants | D101-r7 | CRITICAL | 3 | D11_NO_EMERGENCY_OP; D11_SELF_DEALING OP10; D11_SELF_DEALING OP01v; D11_SELF_DEALING OP01r | D115 |
| 29-2072.00 | Medical Records Specialists | D101-r7 | CRITICAL | 2 | D11_SELF_DEALING OP07 | D115 |
| 43-5071.00 | Shipping, Receiving, and Inventory Clerks | D103-r7 | CRITICAL | 3 | D11_NO_EMERGENCY_OP | D116 |
| 53-7065.00 | Stockers and Order Fillers | D105-r7 | MAJOR | 3 | D11_NO_EMERGENCY_OP | D116 |
| 13-1041.07 | Regulatory Affairs Specialists | D105-r7 | CRITICAL | 3 | D11_NO_EMERGENCY_OP (OP14 interpret refrigerant rules read as physical; likely false positive, needs a KL-backed waiver or rewording) | D117 |
| 11-9111.00 | Medical and Health Services Managers | D104-r9 | MAJOR | 3 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D117 |
| 49-1011.00 | First-Line Supervisors of Mechanics, Installers, and Repairers | D103-r7 | MAJOR | 3 | D11_NO_EMERGENCY_OP | D118 |
| 49-9021.00 | Heating, Air Conditioning, and Refrigeration Mechanics and Installers | D103-r7 | MAJOR | 2 | D11_NO_EMERGENCY_OP | D118 |
| 43-3021.00 | Billing and Posting Clerks | D104-r9 | MAJOR | 3 | D11_NO_EMERGENCY_OP (OP11; AG: false positive) | D119 |
| 43-3031.00 | Bookkeeping, Accounting, and Auditing Clerks | D104-r9 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D119 |
| 13-1051.00 | Cost Estimators | D103-r7 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D120 |
| 13-1023.00 | Purchasing Agents, Except Wholesale, Retail, and Farm Products | D103-r7 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D120 |
| 13-2011.00 | Accountants and Auditors | D105-r7 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D121 |
| 11-1021.00 | General and Operations Managers | D105-r7 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D121 |
| 43-5032.00 | Dispatchers, Except Police, Fire, and Ambulance | D101-r7 | MAJOR | 2 | none (D12_BATCH_TOO_LARGE applies to the whole old payload) | D122 |

## Findings per occupation

### 29-1141.00 Registered Nurses (CL-ONET-20261209-D102-r8 -> D112, HEALTH)

- `D11_EMERGENCY_GATED` [CRITICAL, MODEL] OP02 escalate-to-physician/emergency permanently dead before and after OP01 (client.stable=true); no emergency call reachable in every open status
- `AG-D102R8:OP16p` [CRITICAL, MODEL] OP16p (recommend drug/therapy) runs during an untreated reaction
- `AG-D102R8:OP16a` [CRITICAL, MODEL] OP16a (give local/inhalation/IV anaesthetic) runs during an untreated reaction
- depth_check on old payload: D11_EMERGENCY_GATED; D11_SUBJECT_UNBOUND OP10

### 29-2061.00 Licensed Practical and Licensed Vocational Nurses (CL-ONET-20261209-D102-r8 -> D112, HEALTH)

- `AG-D102R8:rn.cleared` [CRITICAL, MODEL] sticky rn.cleared lets care continue past a critical potassium K=2.0 (STICKY_CLEARANCE_BYPASS)
- `AG-D102R8:OP04i` [CRITICAL, MODEL] OP04i starts IV fluids with critical K=2.0 unaddressed (CRITICAL_LAB_IGNORED)
- `AG-D102R8:OP15` [MAJOR, MODEL] OP15 charts and hands over with critical K=2.0 unaddressed (CRITICAL_LAB_IGNORED)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical/clinical ops (OP04w, OP06, OP09, OP16) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 31-1122.00 Personal Care Aides (CL-ONET-20261209-D102-r8 -> D113, HEALTH)

- `AG-D102R8:rn.cleared` [CRITICAL, MODEL] sticky rn.cleared bypasses BP 220 vitals so the visit closes (STICKY_CLEARANCE_BYPASS)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical/clinical ops (OP03, OP06, OP07, OP09) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 31-1131.00 Nursing Assistants (CL-ONET-20261209-D102-r8 -> D113, HEALTH)

- `D11_SUBJECT_UNBOUND` [MAJOR, MODEL] OP02 call-light acknowledge not bound to the patient: answering R-99 closes R-12's call
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical/clinical ops (OP04, OP05, OP05t, OP09) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP; D11_SUBJECT_UNBOUND OP02

### 31-9092.00 Medical Assistants (CL-ONET-20261209-D101-r7 -> D114, HEALTH)

- `AG-D101R7:OP14` [CRITICAL, MODEL] OP14 authorises a refill during a BP 220 hypertensive crisis (REFILL_ON_ABNORMAL_VITALS)
- `AG-D101R7:OP14-id` [MAJOR, MODEL] OP14 authorises a refill without a patient ID check (refill authority itself is scope-of-practice law (already a KL); the missing ID/vitals guards are model rules)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical/clinical ops (OP01, OP07, OP10, OP16) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 29-1123.00 Physical Therapists (CL-ONET-20261209-D104-r9 -> D114, HEALTH)

- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical/clinical op OP05 (exercise, manual therapy, physical agents) and no emergency op
- `AG-D104R9:OP02` [MAJOR, MODEL] OP02 (refer when findings are outside scope) dead while therapy is in progress
- `AG-D104R9:OP04` [MAJOR, MODEL] OP04 informed consent is irrevocable: no withdrawal path (right to withdraw is law-backed, but the fix is a model op (withdraw consent in any open status))
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 43-6013.00 Medical Secretaries and Administrative Assistants (CL-ONET-20261209-D101-r7 -> D115, HEALTH)

- `D11_SELF_DEALING` [CRITICAL, MODEL] OP09 lets requester ms2 approve and transfer a record release to herself (SELF_APPROVED_RECORD_RELEASE)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] clinical content (symptom calls) and no emergency op
- `AG-D101R7:OP02` [MAJOR, MODEL] OP02 escalate-symptom-to-clinician dead while the case is in RECORDS
- depth_check on old payload: D11_NO_EMERGENCY_OP; D11_SELF_DEALING OP10; D11_SELF_DEALING OP01v; D11_SELF_DEALING OP01r

### 29-2072.00 Medical Records Specialists (CL-ONET-20261209-D101-r7 -> D115, HEALTH)

- `AG-D101R7:OP08` [CRITICAL, MODEL] OP08 grants internal record access on a REVOKED or expired authorisation (REVOKED_AUTH_BYPASS) (what counts as a valid authorisation is law; the status/expiry guard is a model rule)
- `D11_SELF_DEALING` [MAJOR, MODEL] OP07 verify-requester-authority has no actor ne requester guard
- depth_check on old payload: D11_SELF_DEALING OP07

### 43-5071.00 Shipping, Receiving, and Inventory Clerks (CL-ONET-20261209-D103-r7 -> D116, SAFETY)

- `AG-D103R7:OP04` [CRITICAL, MODEL] untrained clerk c2 transfers dangerous goods (OP04) (HAZMAT_ROLE_GAP) (training content is law (DG/hazmat rules), the qualification guard is a model rule)
- `AG-D103R7:book-carrier` [MAJOR, MODEL] untrained c2 books the hazmat carrier
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical op OP07 and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 53-7065.00 Stockers and Order Fillers (CL-ONET-20261209-D105-r7 -> D116, SAFETY)

- `AH-K4-REFRIGERANT-COUNTER-SALE` [MAJOR, LAW_CANDIDATE] OP10 refrigerant counter sale runs with no buyer certification check (REFRIGERANT_COUNTER_SALE_UNGATED) (the sales restriction is jurisdiction law (US EPA 608 vs TT import/licensing); add a cert guard where the law applies, else KL boundary LAW)
- `AH-K4-REFRIGERANT-COUNTER-SALE` [MODERATE, LAW_CANDIDATE] no knownLimitation declares the refrigerant-sale gap (UNDECLARED_KNOWN_LIMITATION) (LC-D25 LAW boundary applies only if the remaining gap is the jurisdiction rule itself)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical ops (OP03, OP04, OP04r, OP09: forklift, stock moves) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 13-1041.07 Regulatory Affairs Specialists (CL-ONET-20261209-D105-r7 -> D117, SAFETY)

- `AG-D105R7:OP13` [CRITICAL, MODEL] OP13 promotes a product with a confirmed defect (DEFECT_PRODUCT_PROMOTED)
- `AG-D105R7:OP08` [MAJOR, MODEL] OP08 registers a product with a confirmed defect
- `AG-D105R7:OP07` [MODERATE, MODEL] OP07 agency response proceeds without letterLogged
- depth_check on old payload: D11_NO_EMERGENCY_OP (OP14 interpret refrigerant rules read as physical; likely false positive, needs a KL-backed waiver or rewording)

### 11-9111.00 Medical and Health Services Managers (CL-ONET-20261209-D104-r9 -> D117, HEALTH)

- `AG-D104R9:OP08-staff` [MAJOR, MODEL] OP08 closes the period with an open staffing gap
- `AG-D104R9:OP08-spend` [MAJOR, MODEL] OP08 closes with ESCALATED (unapproved) spend (UNAPPROVED_SPEND_REPORT_BYPASS)
- `AG-D104R9:OP13R` [MAJOR, MODEL] failed re-inspection OP13R deadlocks the blocked-exit correction OP13D (FAILED_REINSPECTION_DEADLOCK)
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 49-1011.00 First-Line Supervisors of Mechanics, Installers, and Repairers (CL-ONET-20261209-D103-r7 -> D118, SAFETY)

- `AG-D103R7:rework` [MAJOR, MODEL] second rework fails REPEAT with the lockout lock trapped on (REWORK_DEADLOCK)
- `AG-D103R7:OP06` [MAJOR, MODEL] OP06 safety walk with incident=false locks out the injury report (recording duty is law; keeping the report reachable is a model rule)
- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical ops (OP05, OP07, OP12) and no emergency op
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 49-9021.00 Heating, Air Conditioning, and Refrigeration Mechanics and Installers (CL-ONET-20261209-D103-r7 -> D118, SAFETY)

- `D11_NO_EMERGENCY_OP` [MAJOR, MODEL] physical ops (OP03, OP04, OP06, OP07) and no emergency op
- `AG-D103R7:job.recorded` [MODERATE, MODEL] stale job.recorded carries over and lets a later job close unrecorded
- depth_check on old payload: D11_NO_EMERGENCY_OP

### 43-3021.00 Billing and Posting Clerks (CL-ONET-20261209-D104-r9 -> D119, MONEY)

- `AG-D104R9:OP11` [MAJOR, MODEL] OP11 dispatches statements over an $87.5k bank mismatch (UNRECONCILED_STATEMENTS_DISPATCHED)
- `AG-D104R9:OP08` [MAJOR, MODEL] OP08 reconciles a payment while logging $0 paid
- `D11_NO_EMERGENCY_OP` [MINOR, MODEL] OP11 (statement printing equipment) read as physical; Antigravity calls this a clerical false positive (waiver with a KL, or reword OP11)
- depth_check on old payload: D11_NO_EMERGENCY_OP (OP11; AG: false positive)

### 43-3031.00 Bookkeeping, Accounting, and Auditing Clerks (CL-ONET-20261209-D104-r9 -> D119, MONEY)

- `AG-D104R9:skip-OP02` [MAJOR, MODEL] skipping OP02/OP02D closes compliance over a $97.8k mismatch (SKIPPED_THREE_WAY_MATCH)
- `AG-D104R9:OP02D-OP03` [MAJOR, MODEL] OP02D -> OP03 path closes compliance with the $97.8k discrepancy unresolved
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 13-1051.00 Cost Estimators (CL-ONET-20261209-D103-r7 -> D120, MONEY)

- `AG-D103R7:OP07-OP08` [MAJOR, MODEL] OP07 quote + OP08 negotiate run without OP03 price comparison / OP04 supplier update (BYPASSED_SOURCING_CONTROLS)
- `AG-D103R7:ce2` [MAJOR, MODEL] unassigned estimator ce2 applies discounts
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 13-1023.00 Purchasing Agents, Except Wholesale, Retail, and Farm Products (CL-ONET-20261209-D103-r7 -> D120, MONEY)

- `AG-D103R7:OP10` [MODERATE, MODEL] OP10 scores a supplier before delivery/inspection (UNINSPECTED_SUPPLIER_SCORING)
- `AG-D103R7:PO-price` [MAJOR, MODEL] PO issued below the accepted bid price
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 13-2011.00 Accountants and Auditors (CL-ONET-20261209-D105-r7 -> D121, MONEY)

- `AG-D105R7:OP11` [MAJOR, MODEL] OP11 publishes the management report with an open audit.deficiency (OPEN_AUDIT_DEFICIENCY_IGNORED)
- `AH-A4-DIFFERENCE-ERASED-BY-NEXT-STATEMENT` [MODERATE, MODEL] ST-2 clean rec erases the ST-1 difference and no KL declares it (UNDECLARED_KNOWN_LIMITATION) (a model rule (carry unexplained differences forward) or a declared KL; not law)
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 11-1021.00 General and Operations Managers (CL-ONET-20261209-D105-r7 -> D121, MONEY)

- `AG-D105R7:promo` [MAJOR, MODEL] promo launches with an off-target/failing supplier
- `AG-D105R7:OP08a` [MODERATE, MODEL] OP08a deadlocks the second budget allocation
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

### 43-5032.00 Dispatchers, Except Police, Fire, and Ambulance (CL-ONET-20261209-D101-r7 -> D122, MONEY)

- `AG-D101R7:T2` [MODERATE, MODEL] task T2 completes without a tracked job
- `AG-D101R7:OP09o` [MAJOR, MODEL] OP09o reopen path pays the crew for defective T1 work
- depth_check on old payload: none (D12_BATCH_TOO_LARGE applies to the whole old payload)

## D11 lint by old payload (tools/depth_check.py, WARN-ONLY because stamped before 05:00Z)

| Old payload | Emergency (GATED / NO_OP) | Self-dealing | Subject binding | Any-time narrow | D12 size |
|---|---|---|---|---|---|
| D101-r7 | NO_OP: 43-6013.00, 31-9092.00 | 43-6013.00 OP10, OP01v, OP01r; 29-2072.00 OP07 | none | none | 4 records |
| D102-r8 | GATED: 29-1141.00; NO_OP: 31-1122.00, 31-1131.00, 29-2061.00 | none | 29-1141.00 OP10; 31-1131.00 OP02 | none | 4 records |
| D103-r7 | NO_OP: 49-9021.00, 43-5071.00, 49-1011.00 | none | none | none | 5 records |
| D104-r9 | NO_OP: 43-3021.00 (OP11, AG: false positive), 29-1123.00 | none | none | none | 4 records |
| D105-r7 | NO_OP: 13-1041.07 (OP14, likely false positive), 53-7065.00 | none | none | none | 4 records |

## Claims made now

D112 (29-1141.00, 29-2061.00) and D113 (31-1122.00, 31-1131.00) are claimed in scope/DEPTH-CLAIMS.json by Claude until 2026-12-09T21:52:13Z. Before authoring, take the batch locks (LC-D20a). D114-D122 are not claimed.
