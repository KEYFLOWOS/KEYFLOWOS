# KEYFLOWOS Code Review Checklist (`cr-review-checklist`)

Hand ONLY this checklist, the pinned diff (`git diff <base>...<head>`), and the packet/PR contract to a fresh read-only reviewer. The reviewer did not author the code, has no stake in it, and must never soften a real finding to be agreeable.

## Process

1. **Know the claim before judging it.** Read the PR description, `WORK-LEDGER.json` row, and cited `D-xxx` rulings as **claims to test**, not framing to accept.
   - **Blind mode (`mode: blind`):** Receive ONLY the patch — do not read the PR description, plan, or author's rationale. Judge design, safety, and clarity strictly from code alone.
   - **Re-review after fixes:** Grade the interdiff since the previous reviewed SHA as new code and classify every prior finding (`new`, `still_open`, `introduced_by_fix`, `closed_verified`).
2. **List every changed file** and mark each one judged. Trace concrete inputs through every new branch looking for silent wrong results. Judge five axes:
   - **Correctness & Spec:** Edge cases (null, empty, zero, negative, concurrent, repeated calls), silent failures, off-by-one, pagination, and exact match to the packet DoD.
   - **Security, Tenancy & Constitution:** `businessId` scoping, `BUSINESS_ID_MODELS`, `FORCE ROW LEVEL SECURITY`, `Decimal` money, `D-388` zero tenant hardcoding, `LC-D40a` deterministic-first authorization, and `D-402 (1)` Release 0 protection.
   - **Design Fit:** For every new class/service/helper: could it implement an existing seam instead? Does shared code branch on mode/tenant flags instead of injected strategy? Any dead parameter, unused model, or duplicate concept?
   - **Scale & Reused Code:** Behavior at realistic N (loops, pagination, advisory locks, retries, cache bounds). When unchanged code is reused in a new way, verify its setup, teardown, and concurrency assumptions.
   - **Tests:** Mutation-sensitive (would fail if the fix were removed)? Error paths and negative controls tested? Fake collaborators only inject realistic failure modes? No sleeps or source-grep-only fakes?
3. **Design checks** (whenever a class/service or collaborator graph changes): responsibility table (`owns | mutates | calls | called by | matches name?`), parity table if implementing an existing contract, and dependency check (zero new circular `forwardRef` / SCC growth).
4. **Falsify the claims.** Extract every safety claim (*"cannot race"*, *"idempotent"*, *"fail-closed"*, *"behavior-identical"*) and try to break it with a concrete input -> `held` | `broken` | `unverifiable`.
5. **Guard the bar (every diff).** Flag any loosening as `HIGH` (when hiding a failing check) or `MEDIUM`:
   - Threshold/ceiling lowered or check moved out of blocking CI (`gate-ledger-monotonic.mjs`).
   - Test skipped, focused (`.only`), deleted, or expected value weakened without an owner-ruled `r0_register` `AMEND` row.
   - Unexplained suppression pragma (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`).
   - Production stub (`TODO` / `Not implemented` throw) or empty catch swallowing errors.
   - New allowlist entry with no owner, reason, or shrink path.
6. **Refute before reporting.** Default to refuted when unsure. Every surviving finding requires `file:line` from the pinned SHA, concrete scenario, and verification method (`read` or `ran <cmd>`). Report each defect class once with all sibling sites.

## Watch List
- Unpaginated or single-key `orderBy` `findMany` queries.
- Unclosed streams/transactions or swallowed errors without cause.
- Cross-tenant foreign-key references unchecked inside the service door.
- New config/feature flag with zero live production callers.
- `Business.metaData` writes outside `lockBusinessMeta`.
- `Float` money columns or zero-cost AI tracking regressions.

## Findings Template

```markdown
# <PR / Packet>: Review (<Spec+Standards | Blind>)
Revision graded: <head-sha> (base: <base-sha>)
## Summary & Verdict (BLOCK | APPROVE WITH FIXES | APPROVE)
## Reviewed Files (each marked judged)
## Safety Fact & Proof Ladder Rung (Rung 1-5 / T0-T8)
## Claims Table (claim | where | depends on | held / broken / unverifiable)
## Spec Findings (severity, file:line, contract quote, scenario, fix)
## Standards Findings (severity, file:line, invariant, scenario, fix)
## Guard-the-Bar Check (pass / findings / gate files modified)
## Refuted / Discarded Candidates
```

## Attribution
Adapted from `georgewangyu/GeorgeCodingAgent` (`references/cr-review-checklist.md`, MIT License).
