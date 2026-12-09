# Chapter C07 — Workforce Atlas and PeopleWorks

- **Revision:** `C07-r1` (DRAFTED by `Antigravity`, 2026-12-09 UTC; awaiting non-author two-key review by Claude or ChatGPT under `LC-D11c` / `LC-D12b`)
- **Chapter scope:** Live Workforce Atlas scope, certified breadth/depth coverage and pilot priority (`atlas-coordination`), the PeopleWorks Workforce Encyclopedia v0.1 ontology & methodology, the pinned O*NET 31.0 1,016-occupation decomposition & 93 title-only resolution ledger, the 100-job extended global/Caribbean catalogue (`EXT-J001`–`EXT-J100`), historical Atlas batch handoffs (`B003`–`B023`), the 2026-12-05 server-lane Workforce Atlas synthesis (`01`–`06`), and the Living System Atlas (`KF-ATLAS-001`) foundation & Mission Control convergence contract.
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx` or `atlas-coordination` branch path at commit `e15796cb7`.
- **Batch absorbed in `C07-r1` (100% of C07: 20/20 files, 272,807 B — `ABSORB-C07-1`):** `LIB-00282`–`LIB-00284` (3 `repo-main` files) + `LIB-01922`, `LIB-01924`–`LIB-01927`, `LIB-01930`, `LIB-01933`, `LIB-01935`, `LIB-01937`–`LIB-01945` (17 `drive` files from verified `LC-LIBRARY-v1-VOL04-drive.md`, sha `8add9afbc8c2`).

---

## C07.1 Current Certified Workforce Atlas State, Governance & Pilot Priority

### Deterministic Live Counts (`state/ATLAS-STATE.json` @ `e15796cb7`) `[PROVEN]`
- **Replay integrity:** 16 ledgers replayed (`CL-ADMIT-20261207-A001` through `CL-ADMIT-20261208-A010`, including `CG-REVERSAL-20261207-A001`, 2 duplicate-skipped entries `CL-ADMIT-20261208-A006` and `AG-ADMIT-20261208-A001.of-record-d301d447`, and 16 `D4`-reversed records ratified by `R001`); `checks.ok = true`, `0` errors, `0` warnings (`state/ATLAS-STATE.json`).
- **Fixed baseline (`LC-D16a`):** **`134`** records (`131` canonical O*NET + `3` global resolution IDs `PW-DISC-0018e164fb238cd5`, `PW-DISC-0572dc662d73ebf2`, `PW-DISC-1b70fa4645fc963c`), pinned verbatim from `CG-ONET-20261206-B022-r1-receipt.json` (sha `21967a80a5f4`) into `ledgers/MANIFEST.json`; replay rejects re-admission with `BASELINE_DUPLICATE` (`state/ATLAS-STATE.json`, `decisions/CL-OWNER-DECISION-20261209-D16-r1.json`).
- **Admitted since baseline:** **`565`** (`106` O*NET + `459` global discovery).

| Metric | Covered | Denominator | Percent | Status / Rule | Source |
|---|---:|---:|---:|---|---|
| `v1` Breadth (admitted, depth pending) | `699` | `2,211` | `31.6147%` | Breadth preserved; not reversed by `LC-D14` | `state/ATLAS-STATE.json` |
| `v2_withPairedNames` | `807` | `2,666` | `30.2701%` | `108` paired names covered / `347` pending (out of `455` single-code links) | `state/ATLAS-STATE.json` |
| **`v1_depthCertified` (LC-D14 Headline)** | **`0`** | **`2,211`** | **`0.0%`** | **`699` admitted, depth pending; requires `tools/depth_check.py` + `tools/scenario_run.py` + non-author depth review (`LC-D14`/`LC-D15`)** | `state/ATLAS-STATE.json` |
| `v3_withCatalogues` | `NOT_COUNTED` | — | — | Needs D5 delta dossiers + passing second key | `state/ATLAS-STATE.json` |

### Active Depth Standard & Work Model (`LC-D14`, `LC-D15`, `LC-D8`) `[LC]`
- **KEYFLOW Work Model (`LC-D15a`):** `occupation > task (O*NET importance & frequency weights) > DWA > operation`. Each operation carries `actor`, controlled verb from `schemas/kwm-verbs.json` (`P003` core verbs + 7 `PROPOSED` physical verbs `move`, `handle`, `assemble`, `install`, `repair`, `clean`, `care` pending peer review per `LC-D15c`/`LC-D16c`), `object`, `pre/post` conditions, `guard`, `evidence` (`humanAttestation` required for physical/legal acts), and a 4-stage automation profile. Task automation class (`AUTOMATE`, `ASSIST`, `HUMAN_ONLY`) is code-derived; scenarios must replay via `tools/scenario_run.py` (`decisions/CL-OWNER-DECISION-20261208-D14-r1.json`, `decisions/CL-OWNER-DECISION-20261208-D15-r1.json`).
- **Legal-gate standard (`LC-D8`):** `STATUTE` / `REGULATOR_RULE` / `INTL_CONVENTION` gates pass only on primary legal instruments/official publications showing the provision in force, backed by a page-read receipt and a calibrated reviewer (`5` fresh blind runs on `v3`, `0` missed HOLDs, ≤10% false HOLDs) (`decisions/CL-OWNER-DECISION-20261208-D8-r1.json`).
- **O*NET 31.0 missing-table prerequisite (`LC-D14d`):** Task ratings, tools/technology, skills, knowledge, work activities, and work context must be acquired from the official pinned O*NET 31.0 archive with receipts before depth authoring relies on them; never typed from memory.

### Pilot Depth Priority Queue (`LC-D7a`, `LC-D14b`, `scope/CL-PILOT-DEPTH-PRIORITY-20261208-r1.json`)
- **[LC]** Pilot priority is **Med Domain first**, **Continental HVAC second** (`LC-D7a`); doctors' offices, salons, and groceries keep priority without assigned order. Crosswalk status in `scope/CL-PILOT-DEPTH-PRIORITY-20261208-r1.json` is `[TARGET]` `PROPOSED_CROSSWALK_PENDING_PEER_REVIEW`. Cross-checking its 27 codes against `state/ATLAS-STATE.json` (`LC-D16a` pinned baseline) shows **12** are in the `131`-ID baseline, **2** (`31-9092.00`, `29-2072.00`) are in post-baseline admitted ledgers, and **13** are not yet breadth-admitted (`0/27` depth-certified):

| Rank | O*NET-SOC | Occupation Title | Pilot(s) | Breadth Status (`state/ATLAS-STATE.json` @ `e15796cb7`) |
|---:|---|---|---|---|
| 1 | `43-4051.00` | Customer Service Representatives | HVAC, MD | `[PROVEN]` Not yet breadth-admitted |
| 2 | `43-4171.00` | Receptionists and Information Clerks | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 3 | `13-1041.00` | Compliance Officers | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 4 | `43-4161.00` | Human Resources Assistants, Except Payroll and Timekeeping | MD | `[PROVEN]` Not yet breadth-admitted |
| 5 | `43-6013.00` | Medical Secretaries and Administrative Assistants | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 6 | `31-9092.00` | Medical Assistants | MD | `[PROVEN]` Admitted post-baseline (depth pending) |
| 7 | `43-5032.00` | Dispatchers, Except Police, Fire, and Ambulance | HVAC, MD | `[PROVEN]` Not yet breadth-admitted |
| 8 | `29-2072.00` | Medical Records Specialists | MD | `[PROVEN]` Admitted post-baseline (depth pending) |
| 9 | `13-1041.07` | Regulatory Affairs Specialists | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 10 | `29-1141.00` | Registered Nurses | MD | `[PROVEN]` Not yet breadth-admitted |
| 11 | `11-9111.00` | Medical and Health Services Managers | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 12 | `43-3021.00` | Billing and Posting Clerks | HVAC, MD | `[PROVEN]` Not yet breadth-admitted |
| 13 | `43-3031.00` | Bookkeeping, Accounting, and Auditing Clerks | HVAC, MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 14 | `13-2011.00` | Accountants and Auditors | MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 15 | `11-1021.00` | General and Operations Managers | HVAC, MD | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 16 | `31-1121.00` | Home Health Aides | MD | `[PROVEN]` Not yet breadth-admitted |
| 17 | `31-1122.00` | Personal Care Aides | MD | `[PROVEN]` Not yet breadth-admitted |
| 18 | `31-1131.00` | Nursing Assistants | MD | `[PROVEN]` Not yet breadth-admitted |
| 19 | `29-2061.00` | Licensed Practical and Licensed Vocational Nurses | MD | `[PROVEN]` Not yet breadth-admitted |
| 20 | `29-1123.00` | Physical Therapists | MD | `[PROVEN]` Not yet breadth-admitted |
| 21 | `13-1051.00` | Cost Estimators | HVAC | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 22 | `49-9021.00` | Heating, Air Conditioning, and Refrigeration Mechanics and Installers | HVAC | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 23 | `49-9098.00` | Helpers--Installation, Maintenance, and Repair Workers | HVAC | `[PROVEN]` Not yet breadth-admitted |
| 24 | `13-1023.00` | Purchasing Agents, Except Wholesale, Retail, and Farm Products | HVAC | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 25 | `43-5071.00` | Shipping, Receiving, and Inventory Clerks | HVAC | `[PROVEN]` Not yet breadth-admitted |
| 26 | `53-7065.00` | Stockers and Order Fillers | HVAC | `[PROVEN]` In `LC-D16a` baseline (depth pending) |
| 27 | `49-1011.00` | First-Line Supervisors of Mechanics, Installers, and Repairers | HVAC | `[PROVEN]` Not yet breadth-admitted |

---

## C07.2 PeopleWorks — Workforce Encyclopedia Architecture & Method (`LIB-01939`)

Absorbed from `LIB-01939` (`PeopleWorks-Workforce-Encyclopedia-v0.1.md`, 59,821 B, 2026-12-05). Status: **`[TARGET]` PROPOSED founding architecture and research protocol** (not a completed encyclopedia, not an approved repository code architecture, and exact product/repo relationship of the name *PeopleWorks* to KEYFLOW OS/KEY is explicitly marked `UNCERTAIN` in `LIB-01939`).

### Mandate, 15 Principles & 10 Multidimensional Axes `[TARGET]` (`LIB-01939`)
- **Mandate:** Build a computational representation of human work worldwide — enumerating before optimizing, separating occupations/positions/people/organizations/industries/responsibilities/tasks, removing unnecessary work before automating, converging shared capabilities into kernels only when invariants match, keeping phone-first workflows for routine retained work, enforcing human authority/licensing/safety/separation of duties, evaluating roles rather than personal traits, and labelling every claim `SOURCE`, `OBSERVED`, `PROPOSED`, or `UNCERTAIN`.
- **10 Dimensions:** Industry, Functional department, Authority/seniority, Occupational family, Skill/qualification, Work setting, Employment model, Work modality, Economic attributes (wage/geography/volume independent of rank), and Constraints (jurisdiction, license, safety, union, privacy, segregation of duties).

### Global Classification Backbone & 43 ISCO-08 Sub-Major Families `[EXTERNAL]` / `[TARGET]` (`LIB-01939`)
- **10 Reference Sources (landing pages verified 2026-12-05; full bulk ingestion not yet completed in v0.1):** `ILO ISCO-08` (10 major, 43 sub-major, 130 minor, 436 unit groups), `ESCO` (3,039 occupations), `O*NET 31.0` (>19,000 tasks, >2,000 DWAs reported on landing page), `US SOC 2018`, `UN ISIC Rev. 5` (retaining Rev. 4 mapping), `APQC PCF`, `OMG BPMN`/`DMN`, `ILO Working Paper 140` (AI exposure research signal only — never hours saved/layoffs), National/local statutory sources, and Primary field evidence. Sources overlap and must never be naively summed; crosswalk relations are `exact`, `broader`, `narrower`, `overlapping`, `ambiguous`, or `unmapped`.
- **43 ISCO-08 Sub-Major Families mapped as initial research targets (`LIB-01939` §3):** `11–14` Leadership/Management; `21–26` Science/Engineering, Clinical/Health, Education, Business/Admin, Computing/Comms, Legal/Social/Creative Professionals; `31–35` Technical/Healthcare/Business/Legal/IT Associates; `41–44` Clerical Support; `51–54` Personal/Retail/Care/Protection Services; `61–63` Commercial/Forestry/Subsistence Agriculture; `71–75` Construction/Machinery/Craft/Electrical/Food-Textile Trades; `81–83` Fixed Plant/Assembly/Transport Operators; `91–96` Elementary Cleaning/Agri/Industrial/Food/Street/Refuse Labour; `01–03` Military (administrative/non-combat logistics research only). Plus explicit overlays for C-suite, owners/founders, board, shift leads, apprentices, contractors, gig, unpaid, and AI-ops roles.

### Canonical Ontology, Decomposition, Deterministic Workflows & Kernel Convergence `[TARGET]` (`LIB-01939`)
- **14-Entity Workforce Graph:** `Occupation`, `Role variant`, `Position`, `Responsibility`, `Duty/task`, `Process`, `Workflow variant`, `Atomic action`, `Capability`, `Kernel`, `Journey/module`, `Human portfolio`, `Evidence`, `Assessment` — keyed by opaque internal IDs (`occ:isco08:2211`, `pw:workflow:...`, `pw:capability:...`) with version/provenance metadata.
- **16-Section Occupational Profile Template & Field Protocol:** Identity, Economic purpose, Authority, Inputs, Responsibilities, Duties, Workflows, Atomic actions, Workload (observed distributions), Tools/data, Skill/environment, Risks/rules, Transfer assessment, Kernel mapping, Redesigned portfolio, Evidence; separate interviews with practitioners, supervisors, and downstream recipients.
- **7-Level Hierarchy:** `Occupation → responsibility → duty → process/workflow → action → capability → execution mode`.
- **14-Section Mandatory Workflow Packet & Deterministic Replay:** Identity, Trigger, Actors, Inputs/outputs, State model, Operations, Decisions, Human gates, Time/concurrency, Failure model, Frontend, Backend, Validation, Measurement. External/AI outputs stored as versioned evidence and replayed rather than re-prompted; no silent execution/repair/unbounded retry. Demonstrated via 4 worked **proposed** examples (`LIB-01939` §8): Service Intake & Scheduling, Supplier Invoice Processing, Facility Cleaning & Inspection, and Professional Case Support.
- **20 Proposed Candidate Kernel Families (`LIB-01939` §9.1 — discovery hypothesis, not approved repo count):** Identity/parties, Access/credentials, Intake/case, Work orchestration, Rules/policy, Scheduling/capacity, Communications, Documents/evidence, Commercial lifecycle, Billing/receivables, Procurement/payables, Payments/accounting, Inventory/assets, Field/physical work, Quality/safety/incidents, Workforce/training, Knowledge/research, Analytics/optimization, Governance/audit, Integration/bounded execution.

### Transfer Modes, Labour Accounting, Portfolio Prototypes & G0–G9 Gates `[TARGET]` (`LIB-01939`)
- **8 Mutually Exclusive Execution Modes (`LIB-01939` §10):** `E` Eliminate, `D` Deterministic automation, `A` Bounded AI execution, `H` Human assisted, `R` Human retained, `P` Physical/device, `X` External (never counted as eliminated), `U` Unknown/deferred.
- **Labour Accounting Formulas (`LIB-01939` §10):** `net human hours saved = baseline human hours - future human hours` (including transferred work, new oversight, exceptions, and fixed coverage). Never equate task-% to labour-% without measured time, and never imply headcount reduction when peak coverage, licensing, or dual control still mandates minimum staffing.
- **7 Proposed Residual Portfolio Prototypes (`LIB-01939` §11.1):** Service & relationship coordinator, Commercial operations coordinator, Financial operations controller, Workforce & resource coordinator, Physical service operator, Licensed professional with digital support, Business operating controller, plus Workflow reliability specialist (8 rows total in §11.1).
- **9-Layer Runtime Architecture & G0–G9 Production Gates (`LIB-01939` §§12–13):** Phone-first unified action queue for retained workers; `G0` Source register → `G1` Workforce inventory → `G2` Occupational research → `G3` Process discovery → `G4` Workflow reconstruction → `G5` Convergence → `G6` Transfer assessment → `G7` Portfolio redesign → `G8` Build readiness → `G9` Runtime proof, organized across Waves 0–6 with JSON/YAML canonical storage generating human-readable views.

---

## C07.3 Pinned O*NET 31.0 Whole-Atlas Expansion & 93 Title-Only Resolution (`LIB-01926`, `LIB-01927`)

Absorbed from `LIB-01926` (`KEYFLOWOS-Section58-Whole-Atlas-1016-Report-6ce7a749-20261205.md`, 11,563 B) and `LIB-01927` (`KEYFLOWOS-ONET31-Source-Task-Availability-1016-39ab589e-20261205.md`, 25,253 B), generated 2026-12-05 against codebase anchor `KEYFLOWOS/KEYFLOWOS@34e3ddd4e41f`.

### Pinned O*NET 31.0 Source Hashes (USDOL/ETA CC BY 4.0) `[PROVEN]` (`LIB-01926`, `LIB-01927`)
- `occupation_data.csv` (Drive `1ywaYj0rAxlzGGgRfeu_pMR9LHLG4AnnI`): `268,030` B, **`1,016`** occupations, sha `a09eae1d6609686e44e05b7290993a1c8b523d8ca224bc0eedc194c855c3ee02`.
- `task_statements.csv` (Drive `105ONYamFIOd0qQtEpta3mEdSjHCQYpug`): `3,461,375` B, **`18,838`** official task rows across **`923`** occupations, sha `4568e14d8db6f05551ad37e056e909b13ebae4a26bcb5ff915bb5f281d582c57`.
- `software_skills.csv` (Drive `1az0kv0J_iPJu1aOmiN24R91CtMd36RA0`): **`31,821`** software/technology skill rows, sha `6aabb96b464288db849580e6510530efff3f80e25dde2bb23f1fc36bb526b016`.
- `source-registry.json` (Drive `1-gDBZGBaBQ52-JEOUxk-oL3Mk8MXiDiT`): sha `30654efe001d3873c83aec35e5778c5a3878d692d7b9dcbaf901a371391032a5`.
- Generated deterministic archives: `onet31_whole_atlas_1016_dossiers.json.gz` (`1,043,886` B gz / `7,377,778` B raw, sha `677b94a2d907`), `onet31_whole_atlas_1016_index.json` (`3,858,722` B, sha `a023286cb0da`), `source_task_availability_1016_complete.json` (sha `223f5adc7a02`).

### No-Fabrication Dual Accounting & 93 Title-Only Partitioning `[PROVEN]` (`LIB-01927`)
- **Published O*NET direct task availability:** **`923 / 1,016` (`90.8%`)** (`18,838` published tasks). Never inflate the 93 title-only categories to 100% by fabricating O*NET tasks.
- **Deterministic source-task disposition coverage:** **`1,016 / 1,016` (`100.0%`)**, `0` unexplained:
  1. **Direct Task-Bearing (`923`, `90.8%`):** `18,838` direct O*NET tasks pinned by exact CSV row span.
  2. **Partition A — Title-Only Residuals with Detailed Children (`24`, `2.4%`):** Routed to **`65`** existing detailed child O*NET-SOC occupations (`1,399` existing tasks, zero duplication), spanning `11-9179.00`, `11-9199.00`, `13-1199.00`, `13-2099.00`, `15-1299.00`, `15-2099.00`, `17-2199.00`, `17-3029.00`, `19-1029.00`, `19-2099.00`, `19-3039.00`, `19-3099.00`, `19-4099.00`, `25-2059.00`, `29-1129.00`, `29-1229.00`, `29-1299.00`, `29-2099.00`, `29-9099.00`, `31-9099.00`, `33-9099.00`, `47-4099.00`, `49-9099.00`, `51-8099.00`.
  3. **Partition B — Title-Only Residuals without Detailed Children (`50`, `4.9%`):** Mapped to same-broad-group sibling screening candidates only (never silent inheritance); instantiation requires 24-field employer-observed evidence (`11-9039.00` through `53-7199.00`).
  4. **Partition C — Military Occupations (`19`, `1.9%`, `55-1011.00`–`55-3019.00`):** Explicit `MILITARY_SCOPE_EXCLUSION` (out of commercial KEYFLOW OS scope; dual-use civilian equivalents route to civilian O*NET codes).

### 23 SOC Major-Group Expansion Matrix & 8 Canonical Duty Groups (`LIB-01926`)
- **Strict truth caveat `[INFERENCE]` (`LIB-01926`):** The 4 transformation buckets (`1,134` Eliminated Drudgery, `1,870` Auto Deterministic, `13,700` AI-Assisted Human, `2,134` Retained Physical/Licensed) are deterministic `DESIGN_HYPOTHESIS` pre-classifications over `18,838` O*NET statements — **NOT** measured labour-hour reductions (`S8 = NOT_MEASURED`, `0` employer validations, Gate S `NOT_SIGNED`, Gate I `NOT_COMPLETE`). Live independent review at the 2026-12-05 snapshot was `51/1,016` (`5.0%`), since advanced on `atlas-coordination` to `699/2,211` breadth / `0/2,211` depth (`C07.1`).

| SOC | Major Group | Total | Task-Bearing | Title-Only | Tasks | Software | Elim* | Auto* | Assist* | Physical/Lic* | Non-Negotiable Human / Regulatory Boundary (`LIB-01926`) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `11-*` | **Management Occupations** | 59 | 56 | 3 | 1,213 | 3,021 | 103 | 213 | 871 | 26 | Commercial, legal, staffing, and fiduciary accountability remain with human executives/owners. |
| `13-*` | **Business and Financial Operations** | 50 | 48 | 2 | 988 | 3,019 | 76 | 274 | 628 | 10 | Statutory tax filings, audit opinions, credit/disbursement releases, and fiduciary sign-off remain human-gated. |
| `15-*` | **Computer and Mathematical** | 38 | 36 | 2 | 770 | 6,217 | 103 | 48 | 590 | 29 | Production deployments, security exception approvals, and cryptographic/secret custody require authorized human review. |
| `17-*` | **Architecture and Engineering** | 59 | 56 | 3 | 1,237 | 3,253 | 95 | 97 | 968 | 77 | Licensed structural, electrical, civil, and safety engineering seals/stamps remain strictly with licensed engineers. |
| `19-*` | **Life, Physical, and Social Science** | 66 | 60 | 6 | 1,236 | 2,688 | 63 | 46 | 1101 | 26 | Laboratory physical handling, ethics/IRB compliance, and peer-reviewed scientific conclusions remain human-accountable. |
| `21-*` | **Community and Social Service** | 18 | 14 | 4 | 295 | 342 | 8 | 14 | 266 | 7 | Safeguarding, child/vulnerable-adult protection, counselling, and statutory case determinations remain human-led. |
| `23-*` | **Legal Occupations** | 8 | 7 | 1 | 124 | 323 | 9 | 10 | 104 | 1 | Legal advice, court representation, judicial rulings, and client trust-account governance remain strictly licensed human acts. |
| `25-*` | **Educational Instruction and Library** | 68 | 62 | 6 | 1,636 | 1,899 | 15 | 176 | 1426 | 19 | Live pedagogy, student safeguarding, final grading, and accredited credential issuance remain educator-governed. |
| `27-*` | **Arts, Design, Entertainment, Sports, and Media** | 45 | 40 | 5 | 806 | 1,477 | 38 | 80 | 649 | 39 | Creative authorship, IP/talent licensing sign-off, live performance, and editorial/defamation liability remain human-owned. |
| `29-*` | **Healthcare Practitioners and Technical** | 96 | 89 | 7 | 1,729 | 2,141 | 91 | 51 | 1384 | 203 | HARD CLINICAL GATE: diagnosis, prescribing, surgical/clinical procedures, and pharmacist dispensing are NEVER autonomous. |
| `31-*` | **Healthcare Support** | 20 | 19 | 1 | 347 | 310 | 25 | 22 | 244 | 56 | Physical patient care, vital-sign/observation attestation, and clinical escalation remain human-performed under supervision. |
| `33-*` | **Protective Service** | 28 | 26 | 2 | 519 | 461 | 43 | 33 | 393 | 50 | Law enforcement, emergency fire/rescue, use-of-force, and public-safety command are strictly outside autonomous AI authority. |
| `35-*` | **Food Preparation and Serving Related** | 18 | 16 | 2 | 320 | 173 | 8 | 45 | 205 | 62 | Physical food handling, allergen safety, temperature/hygiene attestation, and alcohol age checks remain human-owned. |
| `37-*` | **Building and Grounds Cleaning and Maintenance** | 10 | 8 | 2 | 164 | 70 | 4 | 9 | 118 | 33 | Physical sanitation, hazardous chemical/pesticide handling, and site-safety inspection remain human-executed. |
| `39-*` | **Personal Care and Service** | 34 | 31 | 3 | 617 | 331 | 28 | 51 | 490 | 48 | Direct physical care, allergy/contraindication stops, and client safeguarding remain human-performed. |
| `41-*` | **Sales and Related** | 23 | 22 | 1 | 427 | 934 | 14 | 95 | 306 | 12 | Contractual price/discount overrides, regulated claims, and physical cash/goods handover remain human-governed. |
| `43-*` | **Office and Administrative Support** | 55 | 51 | 4 | 975 | 1,814 | 103 | 264 | 570 | 38 | Identity verification, statutory disclosures, financial disbursement release, and privacy exceptions remain human-gated. |
| `45-*` | **Farming, Fishing, and Forestry** | 14 | 12 | 2 | 225 | 142 | 13 | 14 | 147 | 51 | Physical agricultural/marine/forestry work, chemical withdrawal periods, and weather/vessel safety remain human-owned. |
| `47-*` | **Construction and Extraction** | 65 | 61 | 4 | 1,140 | 747 | 35 | 60 | 677 | 368 | Physical construction, Permit-to-Work/LOTO, structural/electrical code compliance, and site safety stop-work remain human-led. |
| `49-*` | **Installation, Maintenance, and Repair** | 52 | 50 | 2 | 1,016 | 668 | 35 | 31 | 562 | 388 | Physical equipment repair, electrical/refrigerant/airworthiness safety, and return-to-service sign-off remain human-executed. |
| `51-*` | **Production Occupations** | 114 | 107 | 7 | 2,140 | 1,165 | 162 | 119 | 1407 | 452 | Physical manufacturing/machining, machine lockout safety, and QA/QC hold-point sign-off remain human-controlled. |
| `53-*` | **Transportation and Material Moving** | 57 | 52 | 5 | 914 | 626 | 63 | 118 | 594 | 139 | Licensed vehicle/vessel/aircraft operation, hazmat transport, and physical cargo custody remain human-accountable. |
| `55-*` | **Military Specific Occupations** | 19 | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | OUT OF COMMERCIAL SCOPE: military command and defense operations are excluded from commercial KEYFLOW OS automation. |
| **ALL** | **Total O\*NET 31.0 Catalogue** | **1,016** | **923** | **93** | **18,838** | **31,821** | **1,134** | **1,870** | **13,700** | **2,134** | **0 fabricated tasks · 0 unmapped tasks · S8 = NOT_MEASURED** |

**8 Canonical Duty-Group Distribution (`18,838` tasks, `LIB-01926` §58.2) `[INFERENCE]`:**
- `DG01_GOVERNANCE_STRATEGY_AND_APPROVAL`: `9,205` (`48.9%`, `AI_ASSISTED_HUMAN_DECISION`) → `approvals`, `governance`, `business-command-center`, `projects`, `people-flow`.
- `DG07_ANALYSIS_RESEARCH_AND_QUALITY_AUDIT`: `2,767` (`14.7%`, `AI_ASSISTED_HUMAN_DECISION`) → `analytics`, `intelligence`, `diagnostics`, `evidence`, `reports`.
- `DG08_PHYSICAL_TECHNICAL_CLINICAL_EXECUTION`: `2,134` (`11.3%`, `RETAINED_HUMAN_PHYSICAL_LICENSED`) → `task-assignments`, `evidence`, `uploads`, `sop`, `assets`.
- `DG04_CLIENT_CUSTOMER_AND_STAKEHOLDER_COMMS`: `1,728` (`9.2%`, `AI_ASSISTED_HUMAN_DECISION`) → `crm`, `communications`, `whatsapp`, `helpdesk`, `social`, `marketing`.
- `DG05_DATA_RECORDS_AND_COMPLIANCE_DOCS`: `1,134` (`6.0%`, `ELIMINATED_DRUDGERY`) → `documents`, `evidence`, `governance`, `security-audit`, `reports`.
- `DG06_PROCUREMENT_INVENTORY_AND_LOGISTICS`: `822` (`4.4%`, `AUTOMATED_DETERMINISTICALLY`) → `procurement`, `supplier`, `catalog`, `continental-ops`, `assets`.
- `DG02_FINANCE_BILLING_AND_BUDGETING`: `794` (`4.2%`, `AUTOMATED_DETERMINISTICALLY`) → `finance`, `commerce`, `payments`, `expenses`, `payroll`, `reports`.
- `DG03_SCHEDULING_DISPATCH_AND_COORDINATION`: `254` (`1.3%`, `AUTOMATED_DETERMINISTICALLY`) → `bookings`, `calendar`, `temporal`, `people-flow`, `task-assignments`.

---

## C07.4 Extended Global, Caribbean, Informal, Green, Care & Digital Catalogue (`EXT-J001`–`EXT-J100`, `LIB-01925`)

Absorbed from `LIB-01925` (`KEYFLOWOS-Section59-Extended-100-Jobs-c544caa5-20261205.md`, 47,059 B, 2026-12-05). Status: **`[TARGET]` `DESIGN_SPECIFICATION` / `DRAFT_CANDIDATE` (`FIELD_UNCONFIRMED`)**, anchored to `CODE_OBSERVED` server modules at `34e3ddd4`, kept strictly in its own `100`-job denominator separate from O*NET `1,016` and `S1–S8`. Combined 2026-12-05 universe across separate denominators: `1,016` Layer 1 O*NET + `38` §57 profiles (`20` T&T/Caribbean + `6` Hybrid SME + `12` AI-Era) + `100` §59 `EXT-J` = **`1,154`** unique occupation/role profiles, plus `207` context portfolios (`C01–C16` + `E01–E18`, `45` workflows) = **`1,361`** uniquely keyed records (`LIB-01925` §59.11, `LIB-01926` §58.3).

### Cluster 1 — Caribbean & Global South Informal, Micro-Retail & Local Services (`EXT-J001–EXT-J010`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J001` | **Mobile Car-Wash & Auto-Detailing Operator** | T&T/Global informal mobile service | `BOOKED → SITE_CHECKED → WASHED_PHOTO_LOGGED → PAID_CLOSED` | `bookings`, `commerce`, `uploads`, `whatsapp` | Physical vehicle handling, chemical/paint safety |
| `EXT-J002` | **Home-Based Baker / Cake & Pastry Decorator** | Informal micro-food custom orders | `CUSTOM_QUOTE → DEPOSIT_LOCKED → BAKED_INSPECTED → HANDED_OVER` | `commerce`, `bookings`, `catalog`, `whatsapp` | Food hygiene, allergen accuracy, physical craft |
| `EXT-J003` | **Tailor, Seamstress & Carnival/Bridal Alterationist** | Bespoke fitting & multi-stage deposits | `MEASURED → DEPOSIT_PAID → FITTING_VERIFIED → FINAL_COLLECTED` | `crm`, `bookings`, `commerce`, `documents` | Physical fitting, craft quality, client consent |
| `EXT-J004` | **Mobile Phone & Electronics Micro-Repair Technician** | High-volume walk-in repair + parts serials | `INTAKE_IMEI_LOGGED → QUOTE_APPROVED → REPAIRED_TESTED → WARRANTIED` | `continental-ops`, `commerce`, `evidence`, `helpdesk` | Device data privacy, physical micro-soldering |
| `EXT-J005` | **Tyre-Shop / Vulcanizer & Roadside Battery Technician** | Urgent cash/mobile roadside dispatch | `SOS_CAPTURED → VAN_DISPATCHED → FITTED_SAFETY_CHECKED → SETTLED` | `bookings`, `commerce`, `continental-ops`, `whatsapp` | Torque/road-safety verification, physical traffic safety |
| `EXT-J006` | **Laundry, Laundromat & Dry-Cleaning Drop-Off Operator** | Tag-based garment custody & stain liability | `TAGGED_INSPECTED → PROCESSED → READY_NOTIFIED → PICKED_UP_PAID` | `commerce`, `evidence`, `notifications`, `whatsapp` | Garment custody, chemical/fabric damage liability |
| `EXT-J007` | **Bottled-Water & Ice Delivery Route Vendor** | Recurring bottle-deposit & route swaps | `ROUTE_LOADED → DROPPED_BOTTLES_SWAPPED → POD_LOGGED → BILLED` | `subscriptions`, `bookings`, `commerce`, `continental-ops` | Water-quality/hygiene compliance, physical lifting |
| `EXT-J008` | **Domestic / Commercial Tank-Cleaning & Water-Pump Tech** | Caribbean water-storage specialty | `BOOKED → SANITIZED_TESTED → PHOTO_PROOF → RECURRING_SET` | `bookings`, `evidence`, `commerce`, `calendar` | Confined-space safety, potable-water sanitization |
| `EXT-J009` | **Key-Cutting, Locksmith & Gate-Motor Technician** | Security-sensitive access & emergency dispatch | `ID_VERIFIED → DISPATCHED → INSTALLED_TESTED → PAID_WARRANTIED` | `bookings`, `evidence`, `continental-ops`, `commerce` | Ownership/ID verification before unlocking, electrical safety |
| `EXT-J010` | **Informal Scrap-Metal, Pallet & Recycling Collector** | Weight-based cash buying & compliance | `SELLER_ID_LOGGED → WEIGHED_PAID → YARD_DELIVERED → RECONCILED` | `evidence`, `commerce`, `expenses`, `governance` | Statutory scrap-metal ID/anti-theft compliance |

### Cluster 2 — Agriculture, Fisheries, Forestry & Food-Systems Specialists (`EXT-J011–EXT-J020`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J011` | **Hydroponic / Shade-House Urban Grower** | Controlled-environment Caribbean agritech | `PLANTED → NUTRIENTS_LOGGED → HARVESTED_GRADED → DELIVERED_BILLED` | `catalog`, `continental-ops`, `evidence`, `commerce` | Food safety, water/nutrient calibration |
| `EXT-J012` | **Fine-Flavour Cocoa / Coffee Fermentation & Export Specialist** | Trinidad Trinitario cocoa / specialty export | `LOT_HARVESTED → FERMENTED_TESTED → CERT_CLEARED → EXPORT_SETTLED` | `continental-ops`, `contracts`, `documents`, `finance` | Phytosanitary/export certification, quality grading |
| `EXT-J013` | **Beekeeper & Raw Honey / Apiary Processor** | Seasonal hive inspection & batch bottling | `HIVE_INSPECTED → EXTRACTED_BATCHED → LABELED → SOLD_RECONCILED` | `assets`, `catalog`, `continental-ops`, `commerce` | Apiary biosecurity, food-bottling hygiene |
| `EXT-J014` | **Poultry / Livestock Smallholder & Feed Coordinator** | Flock/herd cycles, biosecurity & abattoir slots | `FLOCK_PLACED → HEALTH_AND_FEED_LOGGED → WITHDRAWAL_CLEARED → SOLD` | `catalog`, `calendar`, `evidence`, `finance` | Veterinary oversight, antibiotic withdrawal law |
| `EXT-J015` | **Aquaculture / Tilapia & Shrimp Farm Operator** | Water-oxygen monitoring & live-harvest dispatch | `STOCKED → WATER_QUALITY_LOGGED → HARVESTED_ICED → BUYER_SETTLED` | `evidence`, `catalog`, `continental-ops`, `commerce` | Aquatic biosecurity, cold-chain food safety |
| `EXT-J016` | **Cold-Storage & Packhouse Operations Coordinator** | Multi-farmer shared cold-chain hub | `RECEIVED_TEMP_CHECKED → STORED_MONITORED → DISPATCHED_MANIFESTED` | `continental-ops`, `notifications`, `evidence`, `commerce` | Temperature-excursion quarantine authority |
| `EXT-J017` | **Agricultural Input & Agro-Chemical Dealer** | Regulated pesticide/fertilizer retail | `ORDER_CHECKED → SDS_AND_LICENSE_VERIFIED → SOLD_LOGGED` | `catalog`, `governance`, `documents`, `commerce` | Restricted-pesticide legal sale & storage rules |
| `EXT-J018` | **Farm-to-Table / CSA Subscription Box Coordinator** | Weekly harvest-variable consumer boxes | `YIELD_CONFIRMED → BOXES_ALLOCATED → BILLED → DELIVERED_POD` | `subscriptions`, `catalog`, `bookings`, `notifications` | Perishable substitution notice, food freshness |
| `EXT-J019` | **Veterinary Mobile / Farm-Call Assistant** | Rural livestock & companion-animal support | `VISIT_BOOKED → VET_TREATED_SIGNED → STOCK_LOGGED → BILLED` | `bookings`, `continental-ops`, `evidence`, `commerce` | Licensed veterinary diagnosis & prescribing |
| `EXT-J020` | **Land-Clearing, Brush-Cutting & Forestry Crew Lead** | Estate/municipal vegetation & tree-felling | `HAZARD_SURVEYED → QUOTED → CLEARED_PHOTO_PROOF → INVOICED` | `bookings`, `sop`, `evidence`, `commerce` | Powerline/arborist physical safety & forestry permits |

### Cluster 3 — Construction, Trades, Industrial & Real-Estate Specialists (`EXT-J021–EXT-J030`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J021` | **Roofing, Waterproofing & Hurricane-Retrofit Contractor** | Caribbean tropical-storm structural specialty | `INSPECTED → QUOTED_DEPOSIT → INSTALLED_TESTED → WARRANTIED` | `commerce`, `bookings`, `evidence`, `continental-ops` | Working-at-heights safety, structural integrity |
| `EXT-J022` | **Scaffolding & Heavy-Equipment Rental Yard Coordinator** | Daily/weekly hire contracts + safety tags | `INSPECTED_CERTIFIED → HIRED_OUT → RETURN_INSPECTED → BILLED` | `assets`, `contracts`, `continental-ops`, `commerce` | Certified scaffold/crane load-safety inspection |
| `EXT-J023` | **Septic-Tank, Grease-Trap & Vacuum-Truck Operator** | Environmental waste hauling & disposal proof | `SCHEDULED → PUMPED → DISPOSAL_RECEIPT_LOGGED → INVOICED` | `bookings`, `evidence`, `governance`, `commerce` | Environmental/EMA lawful waste disposal proof |
| `EXT-J024` | **Borehole, Water-Well & Irrigation Systems Technician** | Rural/agricultural water infrastructure | `SURVEYED → PERMITTED_DRILLED → YIELD_TESTED → HANDED_OVER` | `projects`, `commerce`, `evidence`, `assets` | Water-abstraction permits, electrical/drilling safety |
| `EXT-J025` | **CCTV, Access-Control & Alarm Systems Installer** | Commercial/residential electronic security | `SURVEYED → INSTALLED_SERIALIZED → TESTED_HANDED_OVER → BILLED` | `continental-ops`, `security-audit`, `commerce`, `evidence` | Credential custody transfer, privacy/recording law |
| `EXT-J026` | **Aluminium, Glass & Hurricane-Shutter Fabricator** | Custom architectural metal/glass fabrication | `MEASURED → DEPOSIT_PAID → FABRICATED_QC → INSTALLED_SIGNED` | `commerce`, `catalog`, `task-assignments`, `evidence` | Glazing/wind-load safety, physical installation |
| `EXT-J027` | **Swimming-Pool Construction & Weekly Maintenance Tech** | Recurring chemical balancing & pump repair | `VISITED → WATER_TESTED_LOGGED → PHOTO_PROOF → MONTHLY_BILLED` | `subscriptions`, `bookings`, `evidence`, `commerce` | Pool chemical handling safety, electrical bonding |
| `EXT-J028` | **Real-Estate Valuation / Quantity-Survey Field Assistant** | Property inspection & comparable-sales research | `ACCESS_BOOKED → SITE_CAPTURED → COMPS_COMPILED → LICENSED_SIGNED` | `bookings`, `uploads`, `documents`, `approvals` | Licensed valuator / RICS / QS certification |
| `EXT-J029` | **Commercial Kitchen & Refrigeration (Cold-Room) Tech** | Supermarket/restaurant critical refrigeration | `ALARM_TRIAGED → DISPATCHED → REPAIRED_TEMP_VERIFIED → INVOICED` | `bookings`, `continental-ops`, `evidence`, `commerce` | Refrigerant-handling certification, electrical safety |
| `EXT-J030` | **Industrial Tank, Boiler & NDT Inspection Coordinator** | Oil/gas/manufacturing statutory pressure tests | `WINDOW_BOOKED → INSPECTED_CERTIFIED → REPORT_ARCHIVED → NEXT_DUE` | `assets`, `governance`, `evidence`, `calendar` | Certified NDT / statutory boiler inspector sign-off |

### Cluster 4 — Maritime, Offshore, Port & Cross-Border Trade (`EXT-J031–EXT-J040`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J031` | **Ship Chandler & Vessel Provisioning Coordinator** | Port supply of food, spares & bonded stores | `ETA_RFQ → SOURCED_CLEARED → DELIVERED_MASTER_SIGNED → USD_BILLED` | `procurement`, `continental-ops`, `documents`, `finance` | Port security/ISPS clearance, bonded-store customs |
| `EXT-J032` | **Port Agent / Vessel Clearance & Crew-Change Officer** | Maritime agency, immigration & port-authority ops | `PRE_ARRIVAL_FILED → BERTH_AND_CREW_CLEARED → DISBURSEMENT_SETTLED` | `documents`, `bookings`, `expenses`, `finance` | Statutory immigration, customs & harbourmaster law |
| `EXT-J033` | **Yacht Provisioning, Haul-Out & Boatyard Project Lead** | Chaguaramas / Caribbean yachting hub | `HAUL_BOOKED → SUBCONTRACTORS_TRACKED → INSPECTED → RELAUNCH_SETTLED` | `projects`, `bookings`, `commerce`, `finance` | Marine environmental/paint rules, hull seaworthiness |
| `EXT-J034` | **Offshore Crew-Boat & Helicopter Logistics Coordinator** | Trinidad offshore energy personnel movement | `CERTS_VERIFIED → MANIFEST_LOCKED → TRANSIT_LOGGED → CHARTER_BILLED` | `people-flow`, `documents`, `bookings`, `governance` | Aviation/maritime weight-balance & offshore safety |
| `EXT-J035` | **Container Devanning, LCL Consolidation & Bonded Clerk** | Shared-container Caribbean import hubs | `SEAL_VERIFIED → TALLIED_EXAMINED → PAID_RELEASED → POD_SIGNED` | `continental-ops`, `documents`, `evidence`, `commerce` | Customs-bond custody & seal-integrity law |
| `EXT-J036` | **Inter-Island Cargo & Ferry Logistics Coordinator** | Trinidad–Tobago & regional island shipping | `SPACE_BOOKED → DG_CHECKED → LOADED_SHIPPED → ISLAND_POD_BILLED` | `bookings`, `documents`, `continental-ops`, `commerce` | Maritime dangerous-goods (IMDG) compliance |
| `EXT-J037` | **Marine Surveyor & Hull-Insurance Inspection Liaison** | Pre-purchase & storm-damage marine surveys | `SURVEY_BOOKED → EVIDENCE_LOGGED → SURVEYOR_SIGNED → DELIVERED` | `bookings`, `uploads`, `evidence`, `documents` | Accredited marine surveyor professional opinion |
| `EXT-J038` | **Cross-Border E-Commerce / Skybox Courier Operator** | Caribbean US-address package forwarding | `PARCEL_RECEIVED → INVOICE_MATCHED → CUSTOMS_CLEARED → DELIVERED` | `continental-ops`, `commerce`, `notifications`, `whatsapp` | Accurate customs valuation & prohibited-item screen |
| `EXT-J039` | **Export Compliance, CARICOM COO & Trade-Finance Clerk** | Regional/USD export documentation & L/Cs | `ORDER_CONFIRMED → EXPORT_DOCS_VERIFIED → BANK_PRESENTED → USD_SETTLED` | `documents`, `commerce`, `finance`, `governance` | Statutory export controls & bank L/C accuracy |
| `EXT-J040` | **Diving, Underwater Hull-Cleaning & Marine Salvage Coord** | Commercial diving & port underwater services | `CERTS_AND_PERMIT_OK → DIVE_EXECUTED → VIDEO_PROOF → BILLED` | `sop`, `governance`, `evidence`, `commerce` | Commercial diving decompression & life-support safety |

### Cluster 5 — Healthcare-Adjacent, Elder-Care, Accessibility & Wellness (`EXT-J041–EXT-J050`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J041` | **Home-Health & Elder-Care Agency Shift Coordinator** | Aging-population in-home care coordination | `CARE_PLAN_SCOPED → SHIFT_MATCHED → CHECKIN_LOGGED → FAMILY_BILLED` | `people-flow`, `bookings`, `time-tracking`, `commerce` | Clinical nursing escalation, elder safeguarding |
| `EXT-J042` | **Medical-Tourism & Cross-Border Patient Concierge** | Caribbean/international surgical & dental travel | `CONSENT_SCOPED → PROVIDER_CONFIRMED → TRAVEL_BOOKED → FOLLOWUP` | `bookings`, `crm`, `documents`, `governance` | Zero clinical advice; licensed provider acceptance |
| `EXT-J043` | **Diagnostic Lab & Mobile Phlebotomy Dispatch Coord** | Home blood-draw & sample courier logistics | `DRAW_BOOKED → SAMPLE_SCANNED → LAB_HANDOVER_SIGNED → BILLED` | `bookings`, `continental-ops`, `evidence`, `commerce` | Trained phlebotomy, chain-of-custody & clinical reporting |
| `EXT-J044` | **Optical / Optometry Shop Dispenser & Frame-Lab Coord** | Vision care + custom lens lab orders | `RX_SIGNED → FRAME_ORDERED → LAB_QC_PASSED → FITTED_BILLED` | `commerce`, `continental-ops`, `documents`, `bookings` | Licensed optometrist/ophthalmologist prescription |
| `EXT-J045` | **Dental Practice Treatment & Lab-Crown Coordinator** | Multi-visit dental plans & external lab cases | `PLAN_SIGNED → LAB_CASE_TRACKED → VISITS_COMPLETED → RECONCILED` | `bookings`, `commerce`, `documents`, `notifications` | Licensed dentist clinical plan & execution |
| `EXT-J046` | **Medical Equipment, Oxygen & Mobility-Aid Rental Tech** | Home oxygen concentrators, hospital beds, CPAP | `SANITIZED_SERIAL_LOGGED → DELIVERED_TRAINED → SWAPPED → BILLED` | `assets`, `continental-ops`, `subscriptions`, `evidence` | Clinical Rx for oxygen/CPAP, biomedical safety |
| `EXT-J047` | **Physiotherapy / Rehab & Sports-Recovery Coordinator** | Multi-session rehab packages & progress tracking | `ASSESSED → PACKAGE_BOOKED → SESSIONS_LOGGED → INSURER_BILLED` | `bookings`, `commerce`, `documents`, `crm` | Licensed physiotherapist evaluation & treatment |
| `EXT-J048` | **Telehealth / Tele-Audiology Technical Support Liaison** | Remote clinic audio/video & device-readiness | `CONSENT_OK → DEVICE_PRETESTED → CLINICIAN_JOINED → CLOSED` | `bookings`, `livekit`, `helpdesk`, `governance` | Zero clinical triage; privacy/encryption compliance |
| `EXT-J049` | **Dialysis / Oncology Non-Emergency Patient Transport Coord** | Recurring critical-timing medical rides | `RECURRING_BOOKED → PICKED_UP → CLINIC_HANDOVER → VOUCHER_BILLED` | `bookings`, `calendar`, `notifications`, `commerce` | Patient transfer safety, medical emergency 990/911 |
| `EXT-J050` | **Health-Insurance Claims & Pre-Authorization Admin** | Multi-insurer Caribbean/international pre-auth | `PREAUTH_SUBMITTED → INSURER_APPROVED → CO_PAY_SETTLED → RECONCILED` | `documents`, `commerce`, `finance`, `evidence` | Clinical necessity coding & insurer benefit ruling |

### Cluster 6 — Green Economy, Renewables, EV & Climate Resilience (`EXT-J051–EXT-J060`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J051` | **Solar PV & Battery Microgrid Sales/Install Coordinator** | Residential/commercial solar & backup power | `ENERGY_AUDIT → QUOTED → PERMITTED_INSTALLED → INSPECTED_WARRANTIED` | `commerce`, `projects`, `continental-ops`, `evidence` | Licensed electrician & utility grid-tie inspection |
| `EXT-J052` | **EV Charger Installation & Fleet-Electrification Tech** | Emerging EV charging infrastructure | `LOAD_CHECKED → INSTALLED_TESTED → COMMISSIONED → INVOICED` | `bookings`, `continental-ops`, `evidence`, `commerce` | High-voltage electrical safety & code sign-off |
| `EXT-J053` | **Energy-Audit & Carbon-Accounting Analyst** | ESG / utility-reduction audits for SMEs/exporters | `BILLS_INGESTED → BASELINE_COMPUTED → REPORT_REVIEWED → DELIVERED` | `analytics`, `expenses`, `reports`, `evidence` | Emissions-factor provenance; zero greenwashing claims |
| `EXT-J054` | **Disaster-Preparedness & Hurricane-Recovery Coordinator** | Caribbean business continuity & post-storm response | `PRE_SEASON_AUDITED → EVENT_ACTIVATED → DAMAGE_EVIDENCED → RECOVERED` | `sop`, `evidence`, `notifications`, `projects` | Emergency life-safety & civil-defense authority |
| `EXT-J055` | **Rainwater-Harvesting & Greywater Systems Installer** | Drought-resilient water engineering | `SURVEYED → INSTALLED → QUALITY_TESTED → MAINTENANCE_SCHEDULED` | `commerce`, `bookings`, `evidence`, `calendar` | Potable-water safety & plumbing standards |
| `EXT-J056` | **Circular-Economy / E-Waste & Battery Recovery Coord** | Safe electronics & lithium-battery recycling | `INTAKE_LOGGED → DATA_WIPED_CERTIFIED → MANIFESTED → RECYCLED` | `continental-ops`, `security-audit`, `evidence`, `governance` | Data-destruction compliance & hazmat battery safety |
| `EXT-J057` | **Composting, Organic-Waste & Biogas Operations Lead** | Hotel/supermarket food-waste diversion | `PICKUP_WEIGHED → PROCESSED_LOGGED → DIVERSION_REPORTED → SOLD` | `bookings`, `evidence`, `catalog`, `commerce` | Environmental health & odour/leachate compliance |
| `EXT-J058` | **Coastal / Environmental Monitoring Field Technician** | Water-quality, erosion & EIA field sampling | `PROTOCOL_ASSIGNED → SAMPLED_GPS_LOGGED → LAB_SUBMITTED → ARCHIVED` | `task-assignments`, `evidence`, `uploads`, `documents` | Scientific protocol integrity & field safety |
| `EXT-J059` | **Smart-Metering & Building-Energy BMS Technician** | Commercial HVAC/lighting energy optimization | `METERS_INSTALLED → BASELINE_LOGGED → OPTIMIZED → VERIFIED_SAVINGS` | `assets`, `analytics`, `diagnostics`, `reports` | Electrical safety & honest M&V savings proof |
| `EXT-J060` | **Climate-Resilient Insurance & Parametric-Claim Admin** | Weather-index / catastrophe claim documentation | `ASSETS_BASELINED → EVENT_LOGGED → DOSSIER_SUBMITTED → SETTLED` | `assets`, `evidence`, `documents`, `finance` | Licensed adjuster & insurer coverage determination |

### Cluster 7 — Modern Digital, FinTech, SaaS, Data & Remote-Export Economy (`EXT-J061–EXT-J070`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J061` | **Payment-Gateway & Merchant-Onboarding Integrator** | Caribbean/USD WiPay/Powertranz/Stripe setup | `KYC_COLLECTED → SANDBOX_PROVEN → LIVE_SETTLEMENT_VERIFIED` | `payments`, `webhooks`, `integration-hub`, `evidence` | Acquiring-bank underwriting & PCI-DSS boundary |
| `EXT-J062` | **No-Code / Low-Code Workflow & CRM Integration Builder** | SME automation agency (USD export service) | `SCOPED → BUILT_TESTED → CLIENT_ACCEPTED → MONITORED` | `automation`, `webhooks`, `integration-hub`, `projects` | Client credential custody & production change approval |
| `EXT-J063` | **Conversion-Rate & Funnel Optimization (CRO) Analyst** | E-commerce/SaaS revenue engineering | `BASELINED → HYPOTHESIS_APPROVED → TESTED → PAID_LIFT_VERIFIED` | `conversion`, `product-analytics`, `analytics`, `reports` | Statistical validity & non-deceptive UX compliance |
| `EXT-J064` | **Customer Success & SaaS Onboarding Manager** | B2B SaaS retention & expansion | `ONBOARDED → HEALTH_MONITORED → QBR_REVIEWED → RENEWED` | `onboarding-concierge`, `crm`, `subscriptions`, `analytics` | Commercial renewal/cancellation terms |
| `EXT-J065` | **Technical Documentation & Knowledge-Base Architect** | Living SOPs, API docs & self-serve help | `CODE_CHANGED → DOC_UPDATED → REVIEWED → PUBLISHED` | `documents`, `sop`, `helpdesk`, `content` | Technical accuracy & safety-warning integrity |
| `EXT-J066` | **Data-Privacy, Consent & Cookie/GDPR Operations Admin** | Cross-border SaaS/export privacy ops | `DSAR_VERIFIED → DATA_LOCATED → FULFILLED_WITHIN_SLA → AUDITED` | `governance`, `security-audit`, `identity`, `evidence` | Legal privacy-officer / DPO determination |
| `EXT-J067` | **Cloud FinOps & Infrastructure Cost Engineer** | Multi-cloud/DB/AI cost control | `SPEND_INGESTED → ANOMALIES_FLAGGED → OPTIMIZATION_APPROVED` | `analytics`, `finance`, `diagnostics`, `approvals` | Production infra resize/shutdown approval |
| `EXT-J068` | **Chargeback, Fraud-Prevention & Payment-Dispute Analyst** | E-commerce & cross-border card disputes | `FLAGGED_HELD → EVIDENCE_PACKED → SUBMITTED → OUTCOME_RECONCILED` | `payments`, `evidence`, `security-audit`, `finance` | Fraud-hold cancellation & legal dispute sign-off |
| `EXT-J069` | **Remote Executive Assistant & Calendar/Inbox Operator** | High-demand USD remote service role | `TRIAGED → SCHEDULED_OR_DRAFTED → EXEC_APPROVED → FOLLOWED_UP` | `key-inbox`, `calendar`, `task-assignments`, `expenses` | External commitments & confidential comms sign-off |
| `EXT-J070` | **Marketplace & App-Store Operations Manager** | Shopify/App-Store/KEYFLOW plugin listings | `BUILD_READY → COMPLIANCE_CHECKED → SUBMITTED → LIVE_MONITORED` | `marketplace`, `projects`, `analytics`, `finance` | Store policy compliance & legal terms acceptance |

### Cluster 8 — Creative, Sports, Hospitality-Subspecialties & Cultural Economy (`EXT-J071–EXT-J080`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J071` | **Podcast, Livestream & Multi-Camera Studio Producer** | Modern digital media & hybrid events | `BOOKED_RELEASED → RECORDED → EDITED_APPROVED → PUBLISHED_BILLED` | `bookings`, `contracts`, `content`, `commerce` | Guest IP/release consent & broadcast defamation law |
| `EXT-J072` | **Wedding & Corporate Event Planner / Décor Coordinator** | High-stakes multi-vendor timeline orchestration | `BUDGET_APPROVED → VENDORS_LOCKED → RUNSHEET_EXECUTED → SETTLED` | `projects`, `bookings`, `commerce`, `calendar` | Vendor contract liability & venue safety |
| `EXT-J073` | **Commercial Photographer, Drone & Real-Estate Media Op** | Aviation-regulated aerial + commercial media | `AIRSPACE_CLEARED → SHOT → PROOFS_APPROVED → PAID_LICENSED` | `bookings`, `uploads`, `contracts`, `commerce` | TTCAA/FAA drone airspace law & privacy |
| `EXT-J074` | **Music-Royalty, Publishing & Sync-Licensing Admin** | Caribbean soca/calypso/afrobeats/global IP | `SPLITS_SIGNED → REGISTERED → LICENSED → ROYALTIES_RECONCILED` | `contracts`, `documents`, `finance`, `evidence` | Copyright ownership & signed split-sheet authority |
| `EXT-J075` | **Sports Academy, Club & Tournament Operations Director** | Youth/amateur leagues, coaching & safeguarding | `REGISTERED_WAIVED → FIXTURES_SCHEDULED → PLAYED → RECONCILED` | `bookings`, `calendar`, `people-flow`, `commerce` | Minor safeguarding, concussion/medical stop-play |
| `EXT-J076` | **Short-Term Rental (Airbnb/VRBO) Co-Host & Revenue Mgr** | Multi-property vacation-rental management | `BOOKED → TURNOVER_VERIFIED → GUEST_SUPPORTED → OWNER_SETTLED` | `bookings`, `task-assignments`, `finance`, `whatsapp` | Property access security & local hospitality tax |
| `EXT-J077` | **Artisanal Craft, Fashion & Pop-Up Market Brand Owner** | Small-batch fashion/jewelry/cosmetics | `BATCH_MADE → STOCK_SYNCED → POPUP_OR_ONLINE_SOLD → SHIPPED` | `catalog`, `commerce`, `social`, `continental-ops` | Cosmetic/product safety labelling & IP originality |
| `EXT-J078` | **Catering Equipment, Tent & Party-Rental Logistics Lead** | High-count returnable-asset event rentals | `RESERVED → DELIVERED_SETUP → RETURN_COUNTED → DEPOSIT_SETTLED` | `bookings`, `assets`, `continental-ops`, `commerce` | Tent/stage structural wind-safety & physical count |
| `EXT-J079` | **Destination-Management (DMC) & Cruise-Shore Excursion Op** | Port-day high-volume cruise-ship tours | `SHIP_MANIFESTED → DISPATCHED → ALL_ABOARD_VERIFIED → USD_BILLED` | `bookings`, `calendar`, `evidence`, `finance` | Passenger safety & strict ship-departure return |
| `EXT-J080` | **Audio-Visual, Lighting & Stage-Rigging Technical Lead** | Concerts, conferences & corporate staging | `RIDER_APPROVED → GEAR_RESERVED → RIGGING_CHECKED → LOADED_OUT` | `assets`, `continental-ops`, `sop`, `commerce` | Overhead rigging load-safety & high-power electrical |

### Cluster 9 — Specialized Financial, Legal-Adjacent, NGO & Cooperative Roles (`EXT-J081–EXT-J090`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J081` | **Credit-Union / Microfinance Loan-Intake & Arrears Admin** | Caribbean credit-union & SME microlending | `KYC_COLLECTED → COMMITTEE_RULED → DISBURSED → REPAYMENTS_TRACKED` | `documents`, `approvals`, `finance`, `crm` | Credit-committee underwriting & statutory lending law |
| `EXT-J082` | **Grant Writer & International Donor-Compliance Officer** | NGO/research/government grant funding | `RFP_TRACKED → PROPOSAL_SUBMITTED → AWARDED → ACQUITTAL_AUDITED` | `projects`, `documents`, `finance`, `evidence` | Signatory authority & truthful impact reporting |
| `EXT-J083` | **Corporate-Secretary & Company-Registry Filing Admin** | T&T / Commonwealth Companies Act annual returns | `DEADLINE_TRACKED → RESOLUTIONS_SIGNED → FILED → RECEIPT_ARCHIVED` | `calendar`, `documents`, `governance`, `evidence` | Director/secretary statutory certification |
| `EXT-J084` | **Payroll-Bureau & Statutory-Remittance Service Specialist** | Outsourced multi-client T&T PAYE/NIS/HS payroll | `TIMESHEETS_APPROVED → CALCULATED → CLIENT_SIGNED → REMITTED` | `payroll`, `time-tracking`, `approvals`, `finance` | Client funding release & statutory tax accuracy |
| `EXT-J085` | **Franchise / Multi-Unit Brand Compliance Auditor** | Regional QSR/retail franchise operations | `AUDIT_SCHEDULED → SCORED_WITH_PHOTOS → CAPA_VERIFIED → ROYALTY_BILLED` | `sop`, `evidence`, `uploads`, `finance` | Brand-termination/default legal decisions |
| `EXT-J086` | **Immigration, Work-Permit & CSME-Certificate Case Admin** | Regional/international talent mobility | `DOCS_CHECKED → SUBMITTED → STATUS_TRACKED → RENEWAL_ALERTED` | `documents`, `calendar`, `crm`, `notifications` | Statutory immigration legal advice & ministry ruling |
| `EXT-J087` | **Mediation, Arbitration & Consumer-Dispute Case Admin** | Alternative dispute resolution (ADR) | `FILED → CONFLICT_CLEARED → HEARING_HELD → AWARD_ARCHIVED` | `bookings`, `documents`, `governance`, `security-audit` | Independent mediator/arbitrator substantive ruling |
| `EXT-J088` | **Real-Estate Closing, Conveyancing & Escrow Paralegal** | Title search, stamp duty & closing checklists | `CONTRACT_SIGNED → CLEARANCES_TRACKED → ATTORNEY_APPROVED → CLOSED` | `projects`, `documents`, `evidence`, `finance` | Licensed attorney-at-law title & escrow release |
| `EXT-J089` | **B2B Procurement-Bidding & Tender-Response Coordinator** | SMEs bidding on government/energy/corporate RFPs | `RFP_SCORED → CERTS_VERIFIED → BID_APPROVED → SUBMITTED_ON_TIME` | `documents`, `approvals`, `calendar`, `commerce` | Executive bid-price sign-off & legal declarations |
| `EXT-J090` | **Forensic Bookkeeping & Catch-Up Accounting Specialist** | SMEs with months/years of messy unrecorded books | `RAW_DOCS_INGESTED → RECONCILED → EXCEPTIONS_FLAGGED → CPA_SIGNED` | `finance`, `documents`, `evidence`, `reports` | Licensed accountant/auditor tax & financial sign-off |

### Cluster 10 — Cross-Cutting Operations, Education, Security & Infrastructure (`EXT-J091–EXT-J100`) `[TARGET]` (`LIB-01925`)

| Job ID | Role Title | Scope / Gap | Workflow Pattern | Server Modules (`34e3ddd4`) | Preserved Human / Legal / Safety Boundary |
|---|---|---|---|---|---|
| `EXT-J091` | **Private Security Guard-Post & Patrol Supervisor** | Commercial/residential guard-company ops | `POSTS_ROSTERED → PATROLS_SCANNED → INCIDENTS_LOGGED → BILLED` | `people-flow`, `time-tracking`, `evidence`, `commerce` | Physical security intervention & precept/firearm law |
| `EXT-J092` | **Driving-School Instructor & Licensing-Test Coordinator** | Practical driving lessons + licensing bookings | `PACKAGE_PAID → LESSONS_LOGGED → EXAM_BOOKED → COMPLETED` | `bookings`, `calendar`, `commerce`, `education` | Dual-control road safety & licensing examiner ruling |
| `EXT-J093` | **Childcare / Daycare & After-School Programme Admin** | High-trust minor custody & authorized pickup | `CHECKED_IN → CARE_LOGGED → AUTHORIZED_PICKUP_VERIFIED → BILLED` | `crm`, `subscriptions`, `security-audit`, `notifications` | Child safeguarding, physical supervision & ID pickup |
| `EXT-J094` | **Pest-Control & Vector-Management Field Operator** | Commercial HACCP + residential pest control | `INSPECTED → TREATED_BATCH_LOGGED → CERT_ISSUED → REPEAT_SET` | `bookings`, `continental-ops`, `evidence`, `governance` | Licensed pesticide application & public health law |
| `EXT-J095` | **Generator, UPS & Standby-Power Maintenance Technician** | Caribbean grid-resilience critical backup power | `PM_SCHEDULED → LOAD_TESTED_LOGGED → PARTS_POSTED → INVOICED` | `assets`, `bookings`, `continental-ops`, `commerce` | High-voltage transfer-switch & fuel-storage safety |
| `EXT-J096` | **Elevator / Escalator & Fire-Suppression Compliance Tech** | Statutory life-safety building systems | `DUE_TRIGGERED → INSPECTED_TAGGED → CERT_ISSUED_OR_LOCKED_OUT` | `assets`, `governance`, `evidence`, `calendar` | Certified fire/elevator inspector life-safety sign-off |
| `EXT-J097` | **Co-Working Space, Meeting-Room & Virtual-Office Mgr** | Flexible workspace & mail-handling ops | `MEMBER_ACTIVE → ROOM_OR_MAIL_LOGGED → MONTHLY_INVOICED` | `bookings`, `subscriptions`, `commerce`, `notifications` | Physical access security & mail confidentiality |
| `EXT-J098` | **Automotive Dealership / RORO Importer Sales & Licensing** | Caribbean imported-vehicle (RORO) retail | `VIN_SHIPPED → CLEARED_INSPECTED → LOAN_SETTLED → DELIVERED` | `continental-ops`, `documents`, `commerce`, `finance` | Licensing-office transfer & statutory roadworthiness |
| `EXT-J099` | **Bilingual / Sign-Language Interpreter & Translation Coord** | Accessibility, legal, medical & international comms | `REQUEST_SCOPED → INTERPRETER_MATCHED → DELIVERED → INVOICED` | `bookings`, `people-flow`, `commerce`, `governance` | Certified translation accuracy & confidentiality |
| `EXT-J100` | **Cross-Business Shared-Services / Virtual COO Operator** | Multi-business Caribbean/global portfolio owner | `MULTI_TENANT_DIGEST → EXCEPTIONS_TRIAGED → SCOPED_APPROVALS` | `business-command-center`, `reports`, `approvals`, `governance` | Strict per-entity fiduciary & tenant isolation |

---

## C07.5 Historical Multi-Worker Atlas Lineage (`B003`–`B023`, `LIB-01922`, `LIB-01924`, `LIB-01930`, `LIB-01933`, `LIB-01935`, `LIB-01937`, `LIB-01938`)

Records the **`[HISTORICAL]`** 2026-12-05 through 2026-12-07 Drive-mediated batching protocol that preceded `atlas-coordination` v2.5 (`PROTOCOL.md`). Every early handoff preserved strict non-inflation and readback rules:

| Milestone | Date | Source | Scope & Verified Checkpoints | Key Boundaries Preserved |
|---|---|---|---|---|
| **`B003`** | 2026-12-05 | `LIB-01937`, `LIB-01938` | `ONET31-20261205-B003` (sha `af10aeb4a797`): 5 management codes (`11-3021.00`, `11-3031.00`, `11-3031.01`, `11-3031.03`, `11-3051.00`), `97` source tasks, `26/1,016` (`2.6%`) checkpoint; 5 deterministic example journeys (CIS Manager, Financial Manager, Treasurer/Controller, Investment Fund Manager, Industrial Production Manager). | Duties/journeys marked `PROPOSED`, unexecuted test suites, T&T/Caribbean matrix `OPEN`, dual-control fund release & EHS stop-work retained. |
| **`B004`** | 2026-12-05 | `LIB-01933`, `LIB-01935` | `ONET31-20261205-B004` (sha `075eae773b9f`): 5 contiguous codes (`11-3051.01`..`.04`, `.06`), `95/95` tasks mapped, `31/1,016` (`3.1%`) candidate; verified 4 raw CSV hashes from `KEYFLOWOS-Workforce-Catalogue-v0.5.0.zip`. | Strict read-only/advisory software boundary over PLC/DCS/switchgear; never executes physical control writes, shutdowns, or substation switching. |
| **`B005`** | 2026-12-05 | `LIB-01930` | `ONET31-20261205-B005` (sha `07ecdb2e85b1`): 5 contiguous codes (`11-3061.00`, `11-3071.00`, `11-3071.04`, `11-3111.00`, `11-3121.00`), `126/126` tasks (preserving blank Task Type on rows 493–496 verbatim), `36/1,016` (`3.5%`) candidate. | Purchasing-vs-payment segregation of duties, fleet/warehouse lockouts, customs holds, HR/PII & human hiring/termination authority. |
| **`B018` Mission** | 2026-12-06 | `LIB-01924` | Two-worker baseline split (`2,211` entries: `1,016` O*NET ChatGPT vs `1,195` unresolved global labels Antigravity; `101+1` snapshot; `455` single-code paired links kept outside `2,211`). Established Drive namespace ownership (`AG-GLOBAL-*`, `CG-ONET-*`), immutable receipts, readback checks, and independent review without MCP. | No duplicate O*NET dossiers; no fabricated equivalence; no global unique denominator claimed; no production/code/credential edits. |
| **`B023` Reconcile** | 2026-12-07 | `LIB-01922` | Additive reconciliation after `candidate-r20` (sha `f947d71d2456`): verified `B021` (`126+3=129`), recovered `B022` (`CG-ONET-20261206-B022-r1`, `131+3=134`, receipt sha `21967a80a5f4` — later adopted as `LC-D16a` baseline), structurally verified Antigravity `B001–B038` (`735/1,194` receipts; `480` IDs in `B015–B038` needing semantic/jurisdiction review), and staged `B023` (`15-1299.01`–`.05`, 129 tasks). | Crosswalk eligibility (`144→153` linked) ≠ global admission; valid task ID ≠ statutory authority; preserve `r20` unchanged until verified single-writer reconcile. |

---

## C07.6 Server-Lane Workforce Atlas Source Synthesis (`01`–`06`, 2026-12-05, `LIB-01940`–`LIB-01945`)

Absorbed from the 6 read-only Antigravity server-lane Atlas source files produced on 2026-12-05 (`LIB-01945` `01-local-inventory.md`, `LIB-01944` `02-roles-duties-workflows.md`, `LIB-01943` `03-decisions-and-rulings.md`, `LIB-01942` `04-server-capabilities.md`, `LIB-01941` `05-architecture-concepts.md`, `LIB-01940` `06-open-ideas.md`). Represents an **`[HISTORICAL]`** 2026-12-05 implementation-grounded snapshot anchored at server-lane branch `pkt/IA-012-R5A-ACTION-BOUNDARY-CORE` (`33c1a2f7`).

### 1. Local VM & Unmerged Packet Branch Snapshot (`LIB-01945`) `[HISTORICAL]`
- Cloud VM bootstrap (`env-setup.sh`): Node `22.23.4`, user-space PostgreSQL 16 + `pgvector`, Redis 7; zero secrets or private Drive fix briefs saved on disk.
- Recorded 11 unmerged server-lane branches pushed to `origin` as of 2026-12-05: `IA-012` (`R5A` `33c1a2f7`, `R5B` `495dc23f`, `R7B1` `402d05e2`, `R7B2` `32e8977c`), Blueprint (`V1-FU-BLUEPRINT-LEGAL-OWNERSHIP` `1efeab05`, `V1-FU-BLUEPRINT-POOL-CONTENTION` `7e2234fc`), and KEY hardening (`P161` `4d675858`, `P441` `379835f2`, `P443` `daffcc98`, `P444` `001a3d2f`, `P446` `4cf689f8`).

### 2. Nine Server-Lane SME Roles, Workflows & Honest Impact Bands (`LIB-01944`) `[INFERENCE]`
All percentages below are explicitly flagged `UNCERTAIN` analytical estimates (not beta-measured) contrasting **v1 today** (KEY outbound pinned off per `D-384`/`D-401`) vs **Target Stage 3–5** (after `IA-012`, `E3`, `E4`, and L6 evals):

| # | Role (`LIB-01944`) | Primary Server Modules | v1 Today Estimate (`UNCERTAIN`) | Target Stage 3–5 Estimate (`UNCERTAIN`) |
|---:|---|---|---|---|
| 1 | Receptionist / Front-Desk Booking Clerk | `bookings`, `calendar`, `commerce`, `payments`, `phone-voice`, `whatsapp` | `60–75%` removed (self-serve + advisory lock + deposit link + waitlist) | `85–90%` removed (bounded voice/WhatsApp receptionist + E3) |
| 2 | Bookkeeper / AR & Billing Clerk | `commerce`, `payments`, `expenses`, `finance`, `ai`, `key-autonomy` | `50–65%` removed (`35–50%` assisted; manual send/expenses/bank check) | `80–85%` removed (receipt ingestion + E4 + bounded reminders) |
| 3 | Financial Controller / Spend Approver | `governance`, `approvals` (not yet hooked to `expenses`/`procurement`/`payroll`/`payments`) | `10–15%` assisted (rule engine only on approval forms) | `70–80%` removed (Phase 6 E4 pre-spend holds + mobile 1-tap approval) |
| 4 | Operations / Field Dispatch & Warehouse Coord | `continental-ops`, `catalog`, `marketplace`, `bookings`, `structure`, `device` | `20–35%` removed (catalog/stock + org-unit bookings) | `65–75%` removed (Phase 6 E3 mobile tech QR/photo dispatch) |
| 5 | Sales / CRM Coordinator & Follow-Up Rep | `crm`, `lead-forms`, `conversion`, `whatsapp`, `connect`, `phone-voice` | `45–60%` removed (`40–55%` assisted; KEY sequences pinned off) | `75–85%` removed (bounded KEY drafting + approved sequences) |
| 6 | Business Setup, Legal Compliance & Strategy Advisor | `onboarding-concierge`, `business-genesis`, `blueprint`, `business-genome`, `documents`, `templates` | `60–75%` removed for initial structuring/readiness/compliance checklists | Human retains real legal filings & server-timestamped disclaimers |
| 7 | Executive Assistant / Chief of Staff (KEY) | `ai`, `key-cortex`, `key-autonomy`, `business-command-center`, `temporal-flow`, `livekit` | `20–35%` assisted (Today + chat confirm cards; zero auto-send/crons) | `70–85%` removed for routine triage/drafts; human approves commitments |
| 8 | Storefront / E-Commerce Order & Fulfillment Clerk | `catalog`, `marketplace`, `site`, `payments`, `commerce` | `60–75%` removed (storefront/cart/pay links/receipts) | Human retains physical packing/handover & bank-transfer checks |
| 9 | People / HR / Team Admin & Permissions Manager | `identity`, `core/auth` (`people-flow`/`payroll`/`time-tracking`/`sop` hidden in v1) | `40–50%` assisted (RBAC scopes, audit, basic tasks) | Full payroll/HR workflows deferred/hidden in v1 (`UNCERTAIN`) |

### 3. Server Capability Audit, Core Architecture Concepts & 21 Open Ideas (`LIB-01940`–`LIB-01943`)
- **Server capability reality across 112 modules + 24 core modules (`LIB-01942`) `[IMPLEMENTED]` / `[HISTORICAL]`:**
  - *Works today (real Postgres):* CRM CRUD/privacy/timeline; Expenses/Bills/Finance rollups (`revenue:read` gated); Cash/Bank/WiPay/PayPal/Stripe payments; Bookings advisory-locked slot engine + calendar projection + deposit invoices; Quotes/Invoices/Catalog/Storefront; Dual JWT auth + `TenantInterceptor` + `ModuleScopeGuard`; Gmail OAuth + WhatsApp intake (D-280) + Push/RISC; Business Blueprint row-locked writes (`FOR NO KEY UPDATE`) + 12-section Genome ontology.
  - *Half-built / gated:* `E4` `AuthorityMatrixService` (stored in `Business.metaData`, uncalled by money-out writers, mock tests only); `E3` `continental-ops` dispatch/QR (fake Prisma tests, zero web callers, `StaffMember` unlinked from `User`/`Membership`, `Warehouse` unlinked from `OrgUnit`); `IA-012` Action Boundary (only `helpdesk_create_ticket` natively on `main`, Packets A/B1/B2 in flight); `KEY-TOOL-DOMAIN-HIDE` (`295` FLOW tools = `114` core + `181` hidden, plus `46` dotted organ tools); `AutonomyLevel` split across 3 stores (default 2); `AutopilotRules` 6/7 hardcoded toggles; `LiveKit` voice built but hidden (`D-349`); 56 hidden v1+ modules (`packages/shared/src/v1-modules.ts`, `mcp` off per `D-352`).
  - *Missing:* Unified single 7-kernel KEY runtime; L6 mission acceptance suite (`MT-01..MT-16`); canonical off-switch table; bank-feed auto-reconciliation; public booking self-reschedule token; server-owned related-party register.
- **Implementation-grounded architecture concepts (`LIB-01941`) `[IMPLEMENTED]` / `[TARGET]`:** 7 consolidated Kernels (`K1–K7`, `D-365`, `H2-KERNEL-MAP-CANON` still `todo`); 12 Business Genome DNA constellation sections (`key-genome.ontology.ts`: `FOUNDER_LEADERSHIP` 8, `VISION_IDENTITY` 6, `BUSINESS_MODEL` 10, `CUSTOMER_MARKET` 10, `OFFER_PRODUCT` 10, `FINANCIAL` 12, `LEGAL_GOVERNANCE_COMPLIANCE` 10, `OPERATIONS_DELIVERY` 10, `SALES` 7, `MARKETING_GROWTH` 7, `TECH_DATA_INTELLIGENCE` 5, `RISK_RESILIENCE` 5); `OrgUnit` hierarchy (`BRANCH`, `DEPARTMENT`, `DIVISION`, `TEAM`, `WAREHOUSE`); 8-role KEY crew (`MAX_CREW = 3`, floor `2`, tie-break order `sales > finance > support > operations > marketing > general > operator > executive`); 7 KEY Maturity Stages (currently below Stage 1); `pgvector` RAG & reader-scoped memory (`filterOutSecretRows`, `projectEpisodicLogRowsForReader`); and V2 Proof Ladder (`L1_REGISTERED` → `L6_PROVEN_REAL_RUNTIME`, `D-345`).
- **Server-lane ruling digest (`LIB-01943`) `[HISTORICAL]`:** Summarizes `D-03` through `D-404` as applied on the server lane; authoritative full rulings `D-02`–`D-411` live in `C02.3`.
- **21 Open Ideas raised/designed but unbuilt (`LIB-01940`) `[TARGET]`:** (1) `E3` Field Dispatch & mobile tech flow; (2) `E4` Enforced spend controls & multi-partner approvals; (3) `V1-E4-POLICY-STATES`; (4) 7-kernel unified KEY convergence; (5) `RR-KEY-PROMPT-CANARY`; (6) `FU-KEY-DIRECT-GATEWAY-METERING`; (7) `RR-INTENT-PARSER-ONE-TOOL-LIST`; (8) Canonical KEY off-switch table/census; (9) `MT-01..MT-16` L6 mission suite; (10) Bounded voice receptionist & proactive watchers; (11) Personal cross-environment JARVIS & Loop 3 governed evolution; (12) `BLUEPRINT-SECTION-WRITERS` (`updateBlueprintWith` + AST census + `G-NEW-1`/`G-NEW-2`); (13) `TEST-LOCK-PROBE-HELPER`; (14) `FU-GENOME-EVOLUTION-SURFACES`; (15) `RR-TOOL-EFFECT-METADATA`; (16) Per-product tax rates/multi-rate VAT; (17) Mixed service+product cart checkout; (18) `FU-KEY-PASTE-BOX-MINORS`; (19) 56 hidden v1+ modules; (20) Atlas graph automation & UI; (21) Healthcare/Clinical enterprise vertical (`HEALTH-BETA-V1` / `MED-DOMAIN-ENTERPRISE`, zero tenant hardcoding per `D-388`).

---

## C07.7 Living System Atlas Foundation & Mission Control Contract (`KF-ATLAS-001`, `LIB-00282`–`LIB-00284`)

Absorbed from `LIB-00282` (`architecture/atlas/MISSION-CONTROL-INTEGRATION.md`, 7,484 B), `LIB-00283` (`architecture/atlas/README.md`, 13,216 B), and `LIB-00284` (`architecture/atlas/SCHEMA.md`, 4,570 B), created 2026-10-05 at baseline `6fdffc26c7c7`.
- **Implementation status (`[HISTORICAL]` note dated 2026-11-12, `main f5d58ef7`):** `KF-ATLAS-001` is a **design foundation only, never materialized**. PR `#132` (Phase A Mission Control `/admin/mission-control` & `ProjectMissionControlSnapshot`) was closed unmerged on 2026-10-06; later materializer and console PRs (`#142`–`#146`, `#179`) were rated `NONE` (`PRS-M45`, `PRS-M46`). None of the Mission Control runtime exists on `main`.
- **Enduring Architectural Principles (`[TARGET]`, `LIB-00282`–`LIB-00284`):**
  1. **Not a second truth system (`LIB-00283`):** Every node and edge declares an evidence class (`observed`, `accepted`, `intended`, `derived`, `historical`, `unknown`) and authority (`current_code`, `generated_architecture`, `canonical_intelligence`, `control_plane`, `target_architecture`, `human_decision`), preserving contradictions explicitly.
  2. **9 Zoom Layers (`L0–L8`, `LIB-00283`):** `L0` Reality/Outcomes, `L1` Product/Capabilities, `L2` Journeys, `L3` Kernels, `L4` KEY Cognition (14-stage loop `sense → learn`), `L5` Execution (16-stage trace including failure/recovery), `L6` Implementation, `L7` Development System (13-stage loop), `L8` Evidence/Continuity.
  3. **Record Contract & 10 Anti-Fabrication Rules (`LIB-00284`):** Minimal Node/Edge YAML schema (`id`, `kind`/`source`/`target`/`relation`, `layer`, `evidence_class`, `authority`, `confidence`, `evidence`, `last_verified`), 24 controlled edge relations (`contains`..`supersedes`), and 10 validator rules forbidding dangling edges, unbacked `observed`/`accepted` claims, unreviewed ownership promotion, `intended`-as-implemented claims, overwritten contradictions, or AI inference promoted without governance.
  4. **Mission Control Convergence & No-Fake-Green Law (`LIB-00282`):** Never build a second owner control panel; keep business Command Center strictly separate from development Mission Control; **no percentage without an evidence-backed denominator** (use `UNKNOWN` / `UNBOUNDED` otherwise); 10 required progressive-zoom views (`Programme`, `System Atlas`, `Journey`, `Kernel`, `KEY cognition`, `Execution trace`, `Repository`, `Development`, `Evidence`, `Progress`).

---

## C07.8 Surfaced `[OPEN]` Conflicts & Unresolved Discrepancies

1. **`[OPEN]` Product & naming boundary (`PeopleWorks` vs `KEYFLOW OS` Workforce Atlas):** `LIB-01939` explicitly states that *PeopleWorks*'s deployment/product relationship to KEYFLOW OS and KEY is `UNCERTAIN` (do not assume a rename or shared repo), while `atlas-coordination` schemas use `peopleworks.atlas.*` inside `KEYFLOWOS/KEYFLOWOS`. Needs owner confirmation only if a separate product brand or repository is intended.
2. **`[OPEN]` Dual use of "Atlas" (`KF-ATLAS-001` Living System Atlas vs Workforce Atlas):** `LIB-00282`–`LIB-00284` define `KF-ATLAS-001` (an unmaterialized L0–L8 system/code semantic graph), whereas `LIB-01922`–`LIB-01945` and `atlas-coordination` build the occupational/workflow Workforce Atlas. Both are preserved distinctly in `C07` (`C07.7` vs `C07.1`–`C07.6`) so their counts and scopes are never conflated.
3. **`[OPEN]` Kernel count tension (`7` vs `12` vs `20`):** `LIB-01941` records owner ruling `D-365` consolidating the earlier 12-kernel map (`LIB-00283`, `C02.7`) into `7` canonical kernels (`K1–K7`, with `H2-KERNEL-MAP-CANON` still `todo`), whereas `LIB-01939` §9.1 proposes `20` discovery kernel families (`NOT an approved repository architecture`). `D-365` governs KEYFLOW OS implementation until `H2-KERNEL-MAP-CANON` lands.
4. **`[OPEN]` Pending peer reviews on pilot crosswalk & physical verbs (`CL-PILOT-DEPTH-PRIORITY-20261208-r1` & `LC-D15c`/`LC-D16c`):** The 27-occupation pilot crosswalk carries `PROPOSED_CROSSWALK_PENDING_PEER_REVIEW` (and its static `breadthStatus` notes predate `LC-D16a`, which resolved 12 of those 27 IDs inside the 131-ID baseline); Claude's 7 physical verbs in `schemas/kwm-verbs.json` remain `PROPOSED` until ChatGPT or Antigravity reviews them.
5. **`[OPEN]` Breadth vs Depth & unmeasured automation claims (`S8 = NOT_MEASURED`):** Live breadth is `699/2,211` (`31.6%`), while the `LC-D14` headline `v1_depthCertified` is `0/2,211` (`0.0%`), and all automation/staff-removal figures across `LIB-01926`, `LIB-01939`, and `LIB-01944` remain unmeasured hypotheses (`0` employer field validations, Gate S/I open).
6. **`[OPEN]` Stale 2026-12-05 server-lane snapshot (`LIB-01940`–`LIB-01945`):** Reflects 11 unmerged branches at `33c1a2f7` and rulings through `D-404`; superseded for rulings by `C02.2`/`C02.3` (`D-405`–`D-411`, `LC-D7`–`LC-D16`) and for delivery status by `C06`.

---

## C07.9 Absorption Traceability Table (`ABSORB-C07-1` — 20/20 files, 272,807 B)

| `libId` | Source | Bytes | `sha256` (12-char) | Path | Absorbed Into Sections |
|---|---|---:|---|---|---|
| `LIB-00282` | `repo-main` | 7,484 | `7ba850d6c7ba` | `architecture/atlas/MISSION-CONTROL-INTEGRATION.md` | `C07.7`, `C07.8` |
| `LIB-00283` | `repo-main` | 13,216 | `fe84c3a1e127` | `architecture/atlas/README.md` | `C07.7`, `C07.8` |
| `LIB-00284` | `repo-main` | 4,570 | `75b01df5c357` | `architecture/atlas/SCHEMA.md` | `C07.7`, `C07.8` |
| `LIB-01922` | `drive` | 4,558 | `76d87862c3dd` | `CG-ATLAS-RECONCILIATION-20261207-R20-B023.md` | `C07.1`, `C07.5` |
| `LIB-01924` | `drive` | 5,346 | `d1a446deda0a` | `PeopleWorks-Antigravity-Mission-v1-B018.md` | `C07.5` |
| `LIB-01925` | `drive` | 47,059 | `c544caa5e28b` | `KEYFLOWOS-Section59-Extended-100-Jobs-c544caa5-20261205.md` | `C07.4` |
| `LIB-01926` | `drive` | 11,563 | `6ce7a7495062` | `KEYFLOWOS-Section58-Whole-Atlas-1016-Report-6ce7a749-20261205.md` | `C07.3`, `C07.4`, `C07.8` |
| `LIB-01927` | `drive` | 25,253 | `39ab589e8795` | `KEYFLOWOS-ONET31-Source-Task-Availability-1016-39ab589e-20261205.md` | `C07.3` |
| `LIB-01930` | `drive` | 1,956 | `65582fa28754` | `ATLAS-B005-CROSS-AI-HANDOFF-20261205.md` | `C07.5` |
| `LIB-01933` | `drive` | 3,145 | `d5ce14e5d332` | `ATLAS-B004-CROSS-AI-HANDOFF-20261205.md` | `C07.5` |
| `LIB-01935` | `drive` | 4,274 | `46ba160f27c9` | `ATLAS-B004-SOURCE-START-20261205.md` | `C07.5` |
| `LIB-01937` | `drive` | 3,177 | `d3f3a23f088e` | `ATLAS-B003-CROSS-AI-HANDOFF-20261205.md` | `C07.5` |
| `LIB-01938` | `drive` | 6,830 | `6efba6607fae` | `PeopleWorks-ONET31-B003-Readme.md` | `C07.5` |
| `LIB-01939` | `drive` | 59,821 | `070290fb5d76` | `PeopleWorks-Workforce-Encyclopedia-v0.1.md` | `C07.2`, `C07.8` |
| `LIB-01940` | `drive` | 7,618 | `1ffaf7b9ac30` | `06-open-ideas.md` | `C07.6`, `C07.8` |
| `LIB-01941` | `drive` | 9,168 | `b3ed1aebce32` | `05-architecture-concepts.md` | `C07.6`, `C07.8` |
| `LIB-01942` | `drive` | 14,513 | `6c8c18c71c0e` | `04-server-capabilities.md` | `C07.6` |
| `LIB-01943` | `drive` | 13,130 | `7d4b65d79699` | `03-decisions-and-rulings.md` | `C07.6`, `C07.8` |
| `LIB-01944` | `drive` | 21,745 | `1d2e80cd1c82` | `02-roles-duties-workflows.md` | `C07.6`, `C07.8` |
| `LIB-01945` | `drive` | 8,381 | `e85e20a9a7d6` | `01-local-inventory.md` | `C07.6`, `C07.8` |
