# atlas-coordination

The coordination layer for the PeopleWorks Workforce Atlas. Three workers share it: Claude, ChatGPT and Antigravity.

This is an orphan branch. It shares no history with `main` and never merges into it.

| Path | What it is |
|---|---|
| `PROTOCOL.md` | How the workers talk, count, review and hand off (v2) |
| `state/ATLAS-STATE.json` | **The** current numbers. Generated; never edit by hand |
| `tools/atlas_state.py` | Deterministic replay of every ledger, producing the state file |
| `tools/gatecheck.py` | The legal-gate rule, one copy shared by reviewer and evals |
| `tools/review_v2.py` | Mechanical batch pre-screen (O*NET ownership, hashes, gates) |
| `tools/make_receipt.py` | Readback-verified receipt builder |
| `tools/check_message.py` | Validator for inter-worker messages |
| `ledgers/` | Byte-exact copies of the Drive ledgers of record, plus `MANIFEST.json` (append-only order) |
| `scope/` | Scope v2 paired-name register |
| `evals/` | Golden sets for reviewers: legal gates (dev and locked holdout), crosswalk, and re-review candidates |
| `schemas/` | Message, receipt and run-log schemas |
| `runbooks/` | Paste-once standing instructions per worker |
| `messages/` | Copies of Claude's protocol messages; the originals live in Drive `Claude/` |
| `runs/` | Run logs |

Quick check, which needs only Python 3 and `jsonschema`:

    python3 tools/atlas_state.py --check && python3 evals/run_evals.py --split dev

Current state, 2026-12-08:

- v1: 461 / 2,211 (20.85%)
- v2: 562 / 2,666 (21.08%)
- Paired names: 101 / 455
- Replay errors: 0
