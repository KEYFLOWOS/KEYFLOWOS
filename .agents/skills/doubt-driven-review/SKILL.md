---
name: doubt-driven-review
description: "KEYFLOWOS-native adversarial review protocol for one-way doors (schema migrations, RLS, auth/revocation, Release 0 amendments, architecture seams): withhold the author's claim, run adversarial contract-bound review (cross-model on one-way doors), reconcile findings strictly (Act on / Consider / Dismissed), and enforce a 3-cycle escalation bound."
---

# Doubt-Driven Review (KEYFLOWOS Native)

Adapted from `georgewangyu/GeorgeCodingAgent` (`doubt-driven-review`, MIT) for KEYFLOWOS's high-stakes governance decisions (`D-239`/`D-240`, `D-402 (1)` Release 0 register amendments, Prisma migrations/RLS, auth/session boundaries, and multi-PR constitutional seams).

## When to Use `[bl: strong]`

Use BEFORE committing to or merging a **non-trivial or one-way-door decision**:
- New Prisma schema/migration, RLS policy, or immutability trigger.
- Auth, session revocation, tenant isolation, or money-out enforcement boundary.
- Any `r0_register` Release 0 test amendment (`D-402 (1)`) or constitutional gate edit.
- A shared seam that 2+ follow-on PRs will build upon.

Do NOT use on trivial renames, typos, or routine mechanical fixes.

---

## 1. Extract Contract, Withhold Your Claim `[bl: invariant]`

Never bias the reviewer with your reasoning or preferred conclusion:
- Write down your **Claim** in your private scratch notes — **DO NOT pass it to the reviewer**.
- Assemble ONLY two inputs for the reviewer:
  1. **ARTIFACT:** Exact pinned diff, schema, or design text (`file:line` or SHA).
  2. **CONTRACT:** The authoritative ruling (`D-xxx`), packet DoD (`WORK-LEDGER.json`), and non-negotiable invariants (`CANONICAL-STATE.md`).

---

## 2. Select Conditional Lenses `[bl: strong]`

| Lens | Activate When |
|---|---|
| **Correctness** | Always on |
| **Security & Tenancy** | Auth, sessions, credentials, RLS, new routes, money, or non-PHI boundaries |
| **Plan / Seam Conformance** | Multi-PR series or shared interface (checks for parallel seams or scope drift) |
| **Operations & Rollback** | Migrations, schedulers, queues, deploy order, irreversible state changes |
| **Premise** | New abstraction, one-way door, or unchallenged alternatives |

---

## 3. Adversarial Reviewer Prompt `[bl: invariant]`

Paste verbatim at the top of the read-only subagent brief (overrides balanced-verdict defaults):

```text
Adversarial review. Find what is wrong with this artifact under the contract.
Assume the author is overconfident. Look for unstated assumptions, unhandled
edges, hidden coupling or shared state, tenant/security holes, contract
violations, weakened gates, and failure under unexpected input. Do not validate
or summarize. Report concrete issues with file:line and scenario, or say plainly
that you found none after a thorough look.
ARTIFACT: <pinned diff / file paths>
CONTRACT: <quoted rulings / DoD / invariants>
LENS: <selected lenses and why>
```

---

## 4. Cross-Model Rule for One-Way Doors `[bl: strong]`

- Same-model reviewers share the author's blind spots. For genuine **one-way doors**, run independent reviewers across distinct models/lanes where the harness allows (or document `single model` explicitly when only one model is authorized — never silently skip, and never switch subagent model tiers without owner request).
- Two-way doors use one fresh read-only reviewer; mark `single model` transparently in the output.
- External CLIs (if ever used) require explicit owner approval per command, read-only sandbox, and stdin piping (never shell argument interpolation).

---

## 5. Lead Reconciliation `[bl: invariant]`

Reviewer findings are **data, not an automatic verdict**. Re-read the real code at `file:line` before classifying each finding (first matching bucket wins):

1. **Contract misread:** The contract was ambiguous -> clarify contract, then re-run.
2. **Act on:** Concrete defect under the contract -> fix the artifact and re-verify.
3. **Consider:** Real trade-off where fixing may cost more than accepting -> document trade-off explicitly for the owner.
4. **Dismissed:** False under real repo context -> state exact `file:line` or ruling reason.

Filters:
- Findings flagged by BOTH a normal pass and a blind pass (or two independent reviewers) are highest priority.
- Speculative *"what if X is null"* counts only if a real caller can pass null (security/hostile-input findings are exempt and always count).
- *"I would have structured it differently"* with no concrete failure or invariant violation is **Dismissed**.
- Zero performative agreement.

---

## 6. Hard 3-Cycle Escalation Cap `[bl: strong]`

Stop as soon as:
- A pass returns only trivial/already-handled items, OR
- **3 cycles** have completed, OR
- The owner decides to ship or pivot.

If cycle 3 STILL surfaces substantive `Act on` findings, **STOP and escalate to the owner** — do not grind a 4th cycle alone or silently weaken the contract.

---

## Output Format

```text
Claim (withheld from reviewer): <one line>
Reviewers: <lens, mode (normal/blind), model disclosure>
Act on: <finding, file:line, fix applied>
Consider: <finding, trade-off for owner>
Dismissed: <finding, exact file:line or ruling reason>
Stopped: <trivial findings | 3 cycles escalated | owner ruled>
```

## Attribution
Adapted from [georgewangyu/GeorgeCodingAgent `doubt-driven-review`](https://github.com/georgewangyu/GeorgeCodingAgent/blob/main/skills/doubt-driven-review/SKILL.md) (MIT License) and its MIT upstream sources (`addyosmani/agent-skills`, `cursor/plugins/pstack`, `EveryInc/compound-engineering-plugin`, `obra/superpowers`).
