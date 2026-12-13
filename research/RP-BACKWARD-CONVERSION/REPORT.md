# RP-BACKWARD-CONVERSION: Convertible Job Components in KEYFLOW OS

**Owner decision:** `LC-D55d` (`decisions/AG-OWNER-DECISION-20261213-D55-r1.json`)
**Product baseline:** `origin/main@faff7f1a1` (103 V1 visible routes, 107 V1 hidden routes excluded per `V1_HIDDEN_MODULES`, 109 server modules, 9 approval types, 115/115 airlocked KEY tools)
**Empirical corpus:** **343** certified lean dossiers (**5,018** O\*NET 31.0 core duties across 22 SOC major groups + **202** GLOBAL Tier-A aliases).

## 1. Executive Conclusion — Working Backward Changes Everything

Working forward occupation-by-occupation makes 2,211 jobs look like 2,211 separate product builds.
Working **backward from KEYFLOW OS** across all **5,018 real O\*NET core duties** proves the opposite:

- **Only 42 duties (0.84%)** are rated fully `covered` on V1 today, while **2,695 (53.71%)** are `partial` — meaning KEYFLOW OS already has the parent V1 pillar (`Bookings`, `CRM`, `Commerce`, `Expenses`, `Finance`, `Documents`, `Approvals`) and only needs a small reusable deterministic primitive.
- **Just 10 reusable deterministic primitives (`M01–M10`, ZERO AI)** touch **2,115 duties (42.1%)** and **fully unblock 1,067 duties across 327 / 343 (95.3%) of all certified occupations**.
- **Just 30 reusable deterministic primitives (`M01–M10`)** touch **3,163 duties (63.0%)** and **fully unblock 1,976 duties across 343 / 343 (100.0%) of all certified occupations**.
- **Just 40 deterministic primitives** sit inside **6 consolidated Capability Families** — turning the entire Workforce Atlas into a finite, deterministic engineering roadmap (`LC-D52b` capability packets) instead of endless bespoke industry code.
- **Physical / clinical honesty (`M12` boundary):** For hands-on trades and clinical roles (e.g., mechanics, cooks, therapists), "convertible" means KEYFLOW OS converts the **entire digital workflow & attestation shell** (work order, parts/stock consumption, safety checklist, customer approval, billing) while the physical/clinical act itself remains strictly human-retained (`M12`).

### 4-Class Conversion Breakdown Across All 5,018 Certified Duties

| Conversion Class | Duties | Share | Architectural Action |
|---|---:|---:|---|
| **Class 1 — Live V1 Convertible Today** | 42 | 0.8% | Already live on `origin/main@faff7f1a1` (13 V1 visible pillars) |
| **Class 2A — Top 40 Reusable Deterministic Primitives (`M01–M10`)** | 3,391 | 67.6% | **Primary build target** — 6 Capability Families, 1 build unlocks 22–181 occupations each |
| **Class 2B — Long-Tail Deterministic Primitives** | 552 | 11.0% | Secondary/vertical primitives (e.g., AnimalRecord, DeliverableRevision V1.2) |
| **Class 4A — Pure Human / Physical / Clinical Boundary (`M12`)** | 827 | 16.5% | **Do NOT automate core act** — wrap only digital attestation/booking/billing shell |
| **Class 4B — Excluded / Regulated Vertical Boundaries (`LC-D55b`)** | 206 | 4.1% | Explicitly out of V1 SMB scope (gaming, public bodies, banking/lending, commercial airlines) |

## 2. Cumulative Conversion Lift Curve (Deterministic `M01–M10` Only)

| Reusable Primitives Built | Duties Touched | % of All 5,018 Duties | Duties Fully Unblocked | Occupations Reached | % of 343 Occupations |
|---:|---:|---:|---:|---:|---:|
| Top **5** | 1,498 | 29.9% | 642 (12.8%) | 304 / 343 | **88.6%** |
| Top **10** | 2,115 | 42.1% | 1,067 (21.3%) | 327 / 343 | **95.3%** |
| Top **15** | 2,514 | 50.1% | 1,398 (27.9%) | 342 / 343 | **99.7%** |
| Top **20** | 2,792 | 55.6% | 1,623 (32.3%) | 342 / 343 | **99.7%** |
| Top **30** | 3,163 | 63.0% | 1,976 (39.4%) | 343 / 343 | **100.0%** |
| Top **40** | 3,391 | 67.6% | 2,331 (46.5%) | 343 / 343 | **100.0%** |

## 3. The 6 Consolidated Capability Families (Build Once, Convert Hundreds of Jobs)

| Capability Family | Atomic Primitives | Unique Duties Touched | Unique Occupations Touched |
|---|---:|---:|---:|
| **FAM-01 Field & Ops Execution** | 9 (CAP-01, CAP-03, CAP-06, CAP-08, CAP-13...) | 1,355 | 274 / 343 |
| **FAM-02 Universal Filing & Sign-Off** | 5 (CAP-02, CAP-29, CAP-30, CAP-34, CAP-35) | 543 | 201 / 343 |
| **FAM-03 Scheduling, Shifts & Meetings** | 7 (CAP-07, CAP-09, CAP-12, CAP-21, CAP-24...) | 716 | 253 / 343 |
| **FAM-04 Commerce, Stock & Cash** | 13 (CAP-05, CAP-10, CAP-17, CAP-20, CAP-22...) | 943 | 260 / 343 |
| **FAM-05 Team & Delegation** | 2 (CAP-04, CAP-11) | 434 | 208 / 343 |
| **FAM-06 Customer Comms & Service** | 4 (CAP-14, CAP-15, CAP-18, CAP-40) | 341 | 159 / 343 |

## 4. Top 30 Atomic Convertible Components (Ranked by Empirical Duty Leverage)

| Rank | ID | Primitive | FU Source | Mechanism | Pillar | Duties (Par/Mis) | Occs | GLOBAL Aliases | What KEYFLOW OS Builds Once |
|---:|---|---|---|---|---|---:|---:|---:|---|
| 1 | `CAP-01` | **Work Order Ledger** | `FU-ATLAS-WORK-ORDER` | `MECH:M01` | `PIL-02` | **520** (197/323) | 94 | 21 | Promote dispatch jobs from Business.metaData JSON to a real Prisma WorkOrder table with parts, labor time, checklist, photos, and customer sign-off. |
| 2 | `CAP-02` | **Universal Record Attachment & Filing** | `FU-ATLAS-RECORD-FILING` | `MECH:M07` | `PIL-08` | **366** (252/114) | 181 | 98 | Polymorphic attachment & scan/photo filing drawer usable on any V1 record (Contact, Booking, Invoice, Expense, WorkOrder, StaffFile) with document-type tags and retention date. |
| 3 | `CAP-03` | **Internal Equipment & Asset Register** | `FU-ATLAS-EQUIPMENT-REGISTER` | `MECH:M01` | `PIL-06` | **320** (146/174) | 159 | 48 | Register of business-owned tools/equipment with serial/tag, condition, location, staff checkout/return log, and calibration/service history. |
| 4 | `CAP-04` | **Staff Training, Certification & HR File** | `FU-ATLAS-STAFF-FILE` | `MECH:M02` | `PIL-09` | **296** (167/129) | 164 | 83 | Per-team-member record storing certifications/expiry alerts, training logs, performance evaluations, and signed acknowledgements. |
| 5 | `CAP-05` | **Service-to-Inventory Consumption Hook** | `FU-ATLAS-SERVICE-CONSUMPTION` | `MECH:M01` | `PIL-06` | **285** (98/187) | 122 | 27 | Deterministic StockMovement deduction triggered when a Booking or WorkOrder consumes supplies/consumables. |
| 6 | `CAP-06` | **Recurring Operational & Safety Checklist** | `FU-ATLAS-ROUTINE-CHECKLIST` | `MECH:M02` | `PIL-09` | **255** (151/104) | 138 | 57 | Scheduled opening/closing/sterilization/safety/QA checklists with per-item pass/fail, corrective note, and signed human attestation. |
| 7 | `CAP-07` | **Multi-Seat & Resource Capacity Scheduler** | `FU-ATLAS-SLOT-CAPACITY` | `MECH:M03` | `PIL-02` | **227** (145/82) | 106 | 32 | Constraint solver supporting group class seats, rooms/chairs/bays/equipment allocation, and multi-resource overlap checks on Bookings. |
| 8 | `CAP-08` | **Multi-Booking Engagement / Case Container** | `FU-ATLAS-ENGAGEMENT-RECORD` | `MECH:M04` | `PIL-02` | **177** (144/33) | 65 | 51 | Parent Engagement container linking multiple bookings, quotes, invoices, expenses, suppliers, and timeline notes for one client event/case. |
| 9 | `CAP-09` | **Staff Shift Rota & Station Roster** | `FU-ATLAS-SHIFT-ROTA` | `MECH:M03` | `PIL-02` | **169** (129/40) | 109 | 59 | Weekly/monthly shift schedule assigning staff to stations/roles, publishing shifts, and recording actual hours worked. |
| 10 | `CAP-11` | **V1 Team Task Assignment & Follow-Up** | `FU-ATLAS-WORK-ASSIGNMENT` | `MECH:M04` | `PIL-10` | **166** (142/24) | 118 | 94 | First-class V1 assignable internal task (assignee, due date, priority, linked record, completion proof) independent of hidden Projects. |
| 11 | `CAP-10` | **Invoice/Quote Atomic Stock Deduction** | `FU-ATLAS-INVOICE-STOCK` | `MECH:M01` | `PIL-03` | **165** (101/64) | 85 | 52 | Atomic inventory reservation on quote acceptance and stock deduction/reversal on invoice issue/credit-note. |
| 12 | `CAP-12` | **Multi-Attendee Meeting Scheduler** | `FU-ATLAS-MEETING-SCHEDULE` | `MECH:M03` | `PIL-02` | **156** (96/60) | 104 | 72 | Calendar event with internal staff + external contact attendees, agenda/location, and invite notifications from V1 Calendar. |
| 13 | `CAP-13` | **Safety & Operational Incident Register** | `FU-ATLAS-INCIDENT` | `MECH:M02` | `PIL-09` | **135** (95/40) | 79 | 39 | Structured incident log (injury, damage, first aid, near-miss, escalation) linked to booking/job/contact with corrective action status. |
| 14 | `CAP-14` | **Customer Call/Visit/Letter Interaction Log** | `FU-ATLAS-INTERACTION-LOG` | `MECH:M04` | `PIL-01` | **125** (106/19) | 79 | 81 | V1 UI & API door to log inbound/outbound calls, walk-ins, and letters with channel, duration, outcome, and follow-up date on Contact timeline. |
| 15 | `CAP-15` | **Non-Clinical Programme Enrollment & Attendance** | `FU-ATLAS-PROGRAMME-PARTICIPATION` | `MECH:M04` | `PIL-02` | **119** (91/28) | 44 | 6 | Cohort/workshop/community programme roster tracking enrollment, session attendance, and completion without clinical/EHR data. |
| 16 | `CAP-16` | **Customer Item Chain-of-Custody Ledger** | `FU-ATLAS-ITEM-CUSTODY` | `MECH:M01` | `PIL-06` | **104** (64/40) | 58 | 20 | Intake-to-handback custody log with ticket number, item description/condition photo, storage location, and pickup signature. |
| 17 | `CAP-17` | **Itemized Supplier Bill & Reference Number** | `FU-ATLAS-SUPPLIER-BILL-DETAIL` | `MECH:M01` | `PIL-04` | **89** (87/2) | 72 | 58 | Extend Expense(BILL) with supplier invoice number, due date, itemized product/expense lines, and VAT breakdown. |
| 18 | `CAP-18` | **Customer Complaint & Resolution Register** | `FU-ATLAS-COMPLAINT-LOG` | `MECH:M04` | `PIL-01` | **88** (80/8) | 65 | 43 | Structured complaint record linked to contact/booking/invoice with severity, root cause, resolution/refund link, and SLA timer. |
| 19 | `CAP-21` | **Recurring Standing Booking Series** | `FU-ATLAS-REPEAT-BOOKING` | `MECH:M03` | `PIL-02` | **83** (30/53) | 52 | 17 | Recurrence rule (weekly/biweekly/monthly) generating linked booking series for standing clients with single-edit or series-edit. |
| 20 | `CAP-19` | **Daily Site / Field Progress Diary** | `FU-ATLAS-SITE-DIARY` | `MECH:M04` | `PIL-02` | **83** (31/52) | 32 | 2 | Dated per-job daily log capturing weather, crew present, milestones, delays, and site photos. |
| 21 | `CAP-20` | **Recipe / Bill-of-Materials Portion Engine** | `FU-ATLAS-RECIPE-STOCK` | `MECH:M01` | `PIL-06` | **83** (79/4) | 31 | 26 | Composite Product BOM mapping finished menu/manufactured items to exact ingredient/component quantities for costing and stock depletion. |
| 22 | `CAP-22` | **Single-Step Counter POS Checkout & Tips** | `FU-ATLAS-COUNTER-CHECKOUT` | `MECH:M01` | `PIL-03` | **80** (77/3) | 53 | 34 | Unified counter checkout closing booking + service + retail add-ons + tip split + payment method + receipt in one atomic flow. |
| 23 | `CAP-24` | **Per-Service Auto Rebook Cadence** | `FU-ATLAS-REBOOK-INTERVAL` | `MECH:M04` | `PIL-02` | **79** (40/39) | 55 | 22 | Configurable rebook interval (e.g., 4/6/12 weeks) per service that deterministically queues a client rebook reminder upon booking completion. |
| 24 | `CAP-23` | **Versioned Requirements-to-Quote Builder** | `FU-ATLAS-SOLUTION-QUOTE` | `MECH:M01` | `PIL-03` | **79** (70/9) | 45 | 20 | Requirements capture linked to versioned Quote revisions (r1/r2/r3) with diff history and client acceptance. |
| 25 | `CAP-25` | **Account Order & Delivery Fulfillment Tracker** | `FU-ATLAS-ORDER-DELIVERY` | `MECH:M01` | `PIL-03` | **76** (66/10) | 35 | 32 | Promised delivery date, packing/dispatch status transitions, partial delivery tracking, and signed proof-of-delivery on orders. |
| 26 | `CAP-26` | **Compatible Parts & Cross-Ref Catalog** | `FU-ATLAS-PARTS-CATALOG` | `MECH:M07` | `PIL-06` | **73** (42/31) | 37 | 15 | Indexed replacement parts catalog with OEM/aftermarket SKU cross-references, fitment metadata, and supplier lead time. |
| 27 | `CAP-27` | **Make-to-Order Production Ticket** | `FU-ATLAS-PRODUCTION-ORDER` | `MECH:M01` | `PIL-06` | **68** (42/26) | 24 | 9 | Batch/custom production order linking customer order -> BOM inputs -> prep/bake/print/fab stages -> finished goods stock. |
| 28 | `CAP-28` | **End-of-Day Cash-Up & Dual-Check Deposit** | `FU-ATLAS-CASH-UP` | `MECH:M02` | `PIL-05` | **64** (56/8) | 42 | 29 | Till count sheet reconciling expected cash/card receipts against counted tender with mandatory second-person verification and bank deposit slip. |
| 29 | `CAP-29` | **Structured Client Intake Questionnaire** | `FU-ATLAS-QUESTIONNAIRE` | `MECH:M10` | `PIL-01` | **63** (52/11) | 36 | 36 | Declarative form/questionnaire builder attached to booking or contact intake with structured immutable responses. |
| 30 | `CAP-30` | **Contact-Linked Business Letters & Memos** | `FU-ATLAS-BUSINESS-CORRESPONDENCE` | `MECH:M10` | `PIL-08` | **62** (59/3) | 31 | 31 | Templated formal letters, notices, and memos composed in V1, PDF-rendered, and automatically archived on the Contact timeline. |

## 5. Thin Gated AI Layer (`M11` over Deterministic `M01–M10` Shells)

| ID | Thin-AI Component | Engine | Deterministic Shell | Mandatory `llmJustification` (`LC-D40a` / `LC-D53c`) |
|---|---|---|---|---|
| `AI-01` | **Unstructured Client Intake & Call/Meeting Action Extraction** | `ENGINE:E11` | CAP-14 InteractionLog, CAP-11 WorkAssignment, CAP-12 MeetingSchedule | Multi-speaker meeting/call notes and free-form client inquiries contain unstructured natural language that must be parsed into typed drafts before deterministic M04 task/interaction writes. |
| `AI-02` | **Inbound Customer Message Triage & Reply Drafting** | `ENGINE:E10` | CAP-18 ComplaintLog, CAP-30 BusinessCorrespondence, PIL-01 CRM | Free-text customer emails, DMs, and complaint narratives require natural-language classification and polite draft replies gated by human review or deterministic send policies. |
| `AI-03` | **Executive Narrative Commentary over Verified Ledger/KPI Figures** | `ENGINE:E5` | PIL-05 Accounting & Reports, PIL-10 Command Center | All financial/KPI numbers are computed strictly by SQL/M06 statistics; M11 synthesizes plain-English executive briefings and anomaly explanations without altering numbers. |
| `AI-04` | **Creative Storefront, Marketing Copy & Proposal Narrative** | `ENGINE:E10` | PIL-07 Storefront, CAP-23 SolutionQuote, CAP-35 ProofApproval | Persuasive marketing copy, service descriptions, and bespoke proposal narratives are open-ended creative language tasks bounded by deterministic approval and publishing gates. |

## 6. Convertibility by Industry (SOC Major Group Rollup)

| SOC | Industry Group | Certified Occs | Total Duties | After Top 10 | After Top 30 | After Top 40 | Irreducible `M12` / Boundary |
|---|---|---:|---:|---:|---:|---:|---:|
| `49` | Installation, Maintenance & Repair | 32 | 427 | 90.4% | **95.3%** | 95.8% | 2.3% |
| `37` | Building & Grounds Cleaning & Maintenance | 4 | 48 | 72.9% | **89.6%** | 97.9% | 0.0% |
| `51` | Production | 2 | 18 | 50.0% | **88.9%** | 88.9% | 0.0% |
| `53` | Transportation & Material Moving | 5 | 62 | 53.2% | **88.7%** | 90.3% | 0.0% |
| `15` | Computer & Mathematical | 1 | 21 | 57.1% | **81.0%** | 81.0% | 14.3% |
| `35` | Food Preparation & Serving | 14 | 189 | 37.6% | **79.9%** | 81.0% | 5.8% |
| `45` | Farming, Fishing & Forestry | 1 | 27 | 55.6% | **77.8%** | 77.8% | 0.0% |
| `39` | Personal Care & Service | 30 | 350 | 51.1% | **73.1%** | 81.1% | 7.1% |
| `47` | Construction & Extraction | 23 | 383 | 59.8% | **71.8%** | 76.0% | 21.4% |
| `17` | Architecture & Engineering | 2 | 39 | 56.4% | **71.8%** | 71.8% | 10.3% |
| `21` | Community & Social Service | 8 | 136 | 31.6% | **71.3%** | 72.8% | 16.9% |
| `11` | Management | 26 | 417 | 48.2% | **70.3%** | 74.6% | 9.4% |
| `19` | Life, Physical & Social Science | 2 | 33 | 57.6% | **66.7%** | 66.7% | 12.1% |
| `33` | Protective Service | 5 | 101 | 50.5% | **64.4%** | 68.3% | 25.7% |
| `43` | Office & Administrative Support | 44 | 596 | 27.3% | **64.3%** | 73.0% | 15.6% |
| `27` | Arts, Design, Entertainment, Sports & Media | 18 | 216 | 39.4% | **59.7%** | 66.7% | 6.5% |
| `41` | Sales & Related | 20 | 272 | 25.7% | **59.6%** | 67.6% | 11.8% |
| `13` | Business & Financial Operations | 23 | 319 | 34.5% | **57.7%** | 58.6% | 16.3% |
| `31` | Healthcare Support | 13 | 174 | 37.4% | **49.4%** | 55.2% | 37.4% |
| `29` | Healthcare Practitioners & Technical | 61 | 1051 | 31.1% | **44.6%** | 47.7% | 44.1% |
| `25` | Educational Instruction & Library | 4 | 70 | 27.1% | **42.9%** | 65.7% | 22.9% |
| `23` | Legal | 5 | 69 | 18.8% | **23.2%** | 24.6% | 66.7% |

## 7. Non-Convertible & Excluded V1 Vertical Boundaries (`LC-D55b` + `M12`)

| Boundary FU | Class | Duties | Occs | Governing Ruling |
|---|---|---:|---:|---|
| `FU-ATLAS-AIR-CARRIER-SCOPE` | `SCOPED_V1_LC_D55B` | 10 | 2 | Commercial airlines excluded; scoped to charter and air-tour operators only per LC-D55b (Q4). |
| `FU-ATLAS-CLIENT-PORTFOLIO` | `VERTICAL_REGULATED_FINANCE` | 81 | 13 | Investment advisory / brokerage client portfolio ledger (regulated wealth management boundary). |
| `FU-ATLAS-DEPOSIT-TAKING` | `VERTICAL_REGULATED_FINANCE` | 76 | 8 | Deposit-taking and teller banking (regulated financial institution boundary). |
| `FU-ATLAS-GAMING-SCOPE` | `EXCLUDED_V1_LC_D55B` | 55 | 6 | Regulated gaming/betting excluded for v1 per owner ruling LC-D55b (Q2). |
| `FU-ATLAS-LOAN-ACCOUNT` | `VERTICAL_REGULATED_FINANCE` | 96 | 14 | Regulated customer lending/loan-book administration (outside SMB v1 scope without owner ruling). |
| `FU-ATLAS-POLICY-BOOK` | `VERTICAL_REGULATED_INSURANCE` | 60 | 8 | Insurance agency policy underwriting/book of business (regulated intermediary boundary). |
| `FU-ATLAS-PUBLIC-BODY-SCOPE` | `VERTICAL_NON_SMB` | 120 | 18 | Public bodies, courts, municipal councils, and statutory licensing agencies (non-SMB governance). |
| `FU-ATLAS-PURCHASE-FROM-PUBLIC` | `EXCLUDED_V1_LC_D55B` | 1 | 1 | Buying gold/precious metals from the public excluded for v1 per owner ruling LC-D55b (Q5). |

## 8. Highest-Convertibility Occupations (Immediate V1 + Top-30 Wins)

| O\*NET Code | Occupation | Tier | Duties | After Top 30 | Convertibility % | Key Primitives Needed |
|---|---|---|---:|---:|---:|---|
| `49-3011.00` | Aircraft Mechanics and Service Technicians | A | 32 | 32 | **100.0%** | CAP-01, CAP-03, CAP-05, CAP-02, CAP-06 |
| `49-3023.00` | Automotive Service Technicians and Mechanics | B | 26 | 26 | **100.0%** | CAP-06, CAP-01, CAP-10, CAP-05, CAP-26 |
| `49-3031.00` | Bus and Truck Mechanics and Diesel Engine Specialists | B | 23 | 23 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-26, CAP-03 |
| `13-1031.00` | Claims Adjusters, Examiners, and Investigators | A | 18 | 18 | **100.0%** | CAP-18, CAP-08, CAP-02, CAP-14, CAP-30 |
| `49-3022.00` | Automotive Glass Installers and Repairers | B | 18 | 18 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-26, CAP-02 |
| `21-1015.00` | Rehabilitation Counselors | A | 17 | 17 | **100.0%** | CAP-15, CAP-14, CAP-02, CAP-29, CAP-12 |
| `49-2011.00` | Computer, Automated Teller, and Office Machine Repairers | A | 17 | 17 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-33, CAP-14 |
| `43-9022.00` | Word Processors and Typists | A | 15 | 15 | **100.0%** | CAP-30, CAP-02, CAP-11, CAP-14, CAP-16 |
| `47-1011.00` | First-Line Supervisors of Construction Trades and Extraction Workers | B | 15 | 15 | **100.0%** | CAP-19, CAP-08, CAP-04, CAP-13, CAP-02 |
| `43-4071.00` | File Clerks | A | 14 | 14 | **100.0%** | CAP-02, CAP-16, CAP-30, CAP-40, CAP-28 |
| `49-3041.00` | Farm Equipment Mechanics and Service Technicians | B | 14 | 14 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-33, CAP-02 |
| `49-3053.00` | Outdoor Power Equipment and Other Small Engine Mechanics | B | 14 | 14 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-26, CAP-02 |
| `39-4011.00` | Embalmers | B | 13 | 13 | **100.0%** | CAP-08, CAP-07, CAP-16, CAP-11, CAP-06 |
| `43-5061.00` | Production, Planning, and Expediting Clerks | A | 13 | 13 | **100.0%** | CAP-27, CAP-20, CAP-09, CAP-25, CAP-14 |
| `49-3051.00` | Motorboat Mechanics and Service Technicians | B | 13 | 13 | **100.0%** | CAP-01, CAP-10, CAP-05, CAP-26, CAP-34 |
| `13-1081.00` | Logisticians | A | 12 | 12 | **100.0%** | CAP-25, CAP-23, CAP-17, CAP-10, CAP-14 |
| `35-2014.00` | Cooks, Restaurant | A | 12 | 12 | **100.0%** | CAP-20, CAP-06, CAP-27, CAP-09, CAP-11 |
| `39-7011.00` | Tour Guides and Escorts | A | 12 | 12 | **100.0%** | CAP-07, CAP-13, CAP-22, CAP-08, CAP-03 |
| `49-2021.00` | Radio, Cellular, and Tower Equipment Installers and Repairers | B | 12 | 12 | **100.0%** | CAP-01, CAP-02, CAP-03, CAP-19, CAP-10 |
| `49-9062.00` | Medical Equipment Repairers | A | 12 | 12 | **100.0%** | CAP-01, CAP-03, CAP-33, CAP-24, CAP-10 |

## 9. Lowest-Convertibility Occupations (Pure `M12` Physical / Clinical / Judicial Floor)

| O\*NET Code | Occupation | Tier | Duties | After Top 30 | Convertibility % | Irreducible `M12`/Boundary |
|---|---|---|---:|---:|---:|---:|
| `23-1023.00` | Judges, Magistrate Judges, and Magistrates | B | 19 | 1 | 5.3% | 18 |
| `23-1021.00` | Administrative Law Judges, Adjudicators, and Hearing Officers | B | 14 | 1 | 7.1% | 13 |
| `13-1131.00` | Fundraisers | A | 18 | 3 | 16.7% | 2 |
| `23-1012.00` | Judicial Law Clerks | B | 18 | 3 | 16.7% | 15 |
| `13-2081.00` | Tax Examiners and Collectors, and Revenue Agents | A | 12 | 2 | 16.7% | 0 |
| `43-3031.00` | Bookkeeping, Accounting, and Auditing Clerks | A | 12 | 2 | 16.7% | 2 |
| `29-9093.00` | Surgical Assistants | B | 28 | 5 | 17.9% | 21 |
| `31-9094.00` | Medical Transcriptionists | A | 11 | 2 | 18.2% | 8 |
| `41-3031.00` | Securities, Commodities, and Financial Services Sales Agents | A | 10 | 2 | 20.0% | 6 |
| `43-4121.00` | Library Assistants, Clerical | A | 10 | 2 | 20.0% | 0 |
| `29-2012.00` | Medical and Clinical Laboratory Technicians | B | 14 | 3 | 21.4% | 9 |
| `29-2099.05` | Ophthalmic Medical Technologists | B | 31 | 7 | 22.6% | 21 |
| `29-1011.00` | Chiropractors | A | 13 | 3 | 23.1% | 10 |
| `29-1141.03` | Critical Care Nurses | B | 29 | 7 | 24.1% | 22 |
| `29-1125.00` | Recreational Therapists | B | 11 | 3 | 27.3% | 6 |
