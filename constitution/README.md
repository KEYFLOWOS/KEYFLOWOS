# KEYFLOW OS & KEY Living Constitution: chapters (owner decision LC-D11)

The Living Constitution is the **single master** for KEYFLOW OS and KEY (LC-D11). It covers mission, decisions, product, KEY, architecture, delivery, the Workforce Atlas, research, operations, coordination and history. Repository and Drive markdown are source material. Each source is absorbed and then marked with the chapter section that holds it. No source is deleted; all of them stay in LC-LIBRARY-v1.

## Structure

| Chapter | Holds | Main library sources |
|---|---|---|
| C00 Index | How to read the constitution; entry points for the owner, AI workers and engineers; the chapter revision table | — |
| C01 Mission, doctrine and claim vocabulary | What KEYFLOW OS and KEY are, the principles, the truth classes and source precedence | canon, intelligence 00–02, strategy |
| C02 Governance and decisions | Authority; one decision register (LC-D plus the absorbed D-nnn rulings); open owner questions | BUILD-MAP-001 (g), intelligence 04–06, agent-control rulings |
| C03 Product | Domains, surfaces and modules; current product state per domain | blueprint, CRM spec, product docs, UI docs |
| C04 KEY | Cognition, autonomy, Genome, memory, engines and patterns | system maps 03, 04 and 06; key-genome; key docs; memory |
| C05 Architecture and code | Planes mapped to modules, data model, registries, ADRs | `architecture/`, system maps 02, 05 and 07, ADRs |
| C06 Delivery | Plan of record, packets, waves, current state, verification, releases | `docs/reconstruction/`, handoff, V1 status |
| C07 Workforce Atlas and PeopleWorks | Atlas scope, coverage, protocol outcomes | master atlas sections, Drive atlas docs |
| C08 Research and intelligence programme | Journeys, kernels, findings, research dossiers | `docs/intelligence/`, research, rd |
| C09 Operations | Deployment, security, maintenance, reliability, audits | DEPLOYMENT, SECURITY, MAINTENANCE, ops, audits |
| C10 Coordination and agents | Workers, protocol, control room, skills, agent memory | AGENTS, CLAUDE, `.agents/skills`, agent-memory, PROTOCOL |
| C11 History and lineage | What came before and what superseded it; branch versions; earlier master revisions | branches, archive, historical documents |

## Rules

1. **Drafting, verification and admission (LC-D33).** Under owner decision **LC-D33** (`decisions/AG-OWNER-DECISION-20261210-D33-r1.json`), Antigravity owns the Living Constitution absorption pipeline end-to-end: drafting/repairing `constitution/chapters/Cnn-<slug>.md`, running independent source-by-source verification against git/Drive sources with a committed JSON receipt under `constitution/verification/`, and promoting verified rows in the absorption ledger. Non-author peer reviews (`REVIEW_RESULT`) remain valid and accepted; self-absorption without `LC-D33` and a committed verification receipt remains forbidden in CI. Workforce Atlas two-key certification rules are unchanged.
2. **Claim format.** Every material claim carries a truth class (C01.6) and its source, as a library ID or a code path at a named revision.
3. **The absorption ledger.** `constitution/ABSORPTION-LEDGER.jsonl` has exactly one row per library file. Its states are:
   - PENDING, CLAIMED and DRAFTED (work in progress);
   - ABSORBED, which requires either two distinct worker keys (`by != reviewedBy`) OR Antigravity-owned `LC-D33` verification (`ownerDecision="LC-D33"`, `by="Antigravity"`, `reviewedBy="Antigravity-verifier"`, `chapterRevision`, and an existing `verificationReceipt` under `constitution/verification/`);
   - SUPERSEDED, DUPLICATE and LINEAGE.

   `tools/absorption.py` checks the ledger in CI and reports coverage.
4. **Conflicts.** A source that contradicts the master is recorded as OPEN in the chapter, citing both sides, and resolved by C01.6 precedence or an owner decision. It is never silently rewritten.
5. **Live Currency & Input Interception (`tools/lc_sync.py`).** The Living Constitution is operated as an alive system via `tools/lc_sync.py`:
   - `python3 tools/lc_sync.py scan` detects new owner decisions (`decisions/*OWNER-DECISION*.json`), live `state/ATLAS-STATE.json` shifts, `origin/main` `.md` diffs, and newly dropped multi-format files (`.md`, `.docx`, `.txt`, `.json`, `.yaml`, `.csv`, `.pdf`).
   - `python3 tools/lc_sync.py ingest <path>` intercepts any new or updated document by SHA-256 (deduplicating against both `ABSORPTION-LEDGER.jsonl` and `DELTA-QUEUE.jsonl`), scans privacy hygiene, auto-routes to `C01`–`C11`, and queues a `DELTA-xxxxx` entry in `constitution/DELTA-QUEUE.jsonl`.
   - `python3 tools/lc_sync.py sync` refreshes deterministic live-managed blocks (`<!-- LC-LIVE:... -->`) in `C00`, `C02`, and `C07` and updates `constitution/INGESTION-STATE.json`; `python3 tools/lc_sync.py --check` enforces currency in CI; `.github/workflows/lc-auto-sync.yml` automatically refreshes live blocks and `ONTOLOGY.json` whenever decisions, `ATLAS-STATE.json`, or `kwm-verbs.json` change; `python3 tools/lc_sync.py bundle` assembles the LATEST single-file bundle for Drive readers.
6. **Unified Machine-Readable Ontology (`constitution/ONTOLOGY.json`).** `python3 tools/ontology.py build` deterministically compiles all 5 constitutional ontology layers (C01.6 truth classes, C02 `KF-CONCEPT-001..042` + 7 naming axes + prohibited synonyms + distinctions, live `schemas/kwm-verbs.json` controlled verbs, C05/C06/C08 entity clusters/domains/kernels/journeys/engines, and C04 KEY cognition axes & maturity stages) into `constitution/ONTOLOGY.json`. Enforced in blocking CI by `python3 tools/ontology.py --check` and `tests/test_ontology.py`; queryable via `python3 tools/ontology.py query <term> [--json]`.
7. **Packets.** Absorption work is claimed in batches of at most about 300 KB of source with `CLAIM ABSORB-<chapter>-<n> until <UTC>`. The first batches are the current-truth documents: the handoff, BUILD-MAP-001 rulings, V1 status, AGENTS and CLAUDE, the architecture registries and the system maps.
