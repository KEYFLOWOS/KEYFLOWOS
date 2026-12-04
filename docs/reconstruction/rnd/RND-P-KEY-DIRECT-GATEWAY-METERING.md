# RND-P-KEY-DIRECT-GATEWAY-METERING: services that call the model gateway without the usage service

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Cluster
`RND-P-KEY-DIRECT-GATEWAY-METERING`, follow-up FU-KEY-DIRECT-GATEWAY-METERING (`WORK-LEDGER.json`, source P443 R2).
Read on 2026-12-03 against `origin/main` at `d4e188fa5`. Paths are under `apps/server/src/modules/` unless they
start with another root.

**Everything here is traced, not run.** This is the public record. The site-level detail is in the private brief
`RND-P-KEY-DIRECT-GATEWAY-METERING-PRIVATE-BRIEF.md`, held by the owner. A security review moved it there.

## 0. Summary

- **What is wrong.** `ModelGatewayService` has two dispatch methods, `complete` and `streamComplete`. 30 call sites
  in 17 files call them without `AiUsageService`, where credits, the rate limit and the usage log live.
- **Counts.** 16 of the 30 sites are live. 14 have no caller in production code.
- **Spend caps.** On main the spend caps do not cover these calls. Main sums the usage log only
  (`ai/model-gateway.service.ts:2043-2060`).
- **Recommendation.** Keep one door through the usage service; do not meter inside the gateway (section 5.1).
  Packets: A a shrink-only census of direct callers, B the live sites go behind the usage service, C dead sites
  that no test reaches are removed and the two spend tables reconcile.
- **Status.** A may proceed once P443 R3 is merged (it needs no owner answer). B is blocked on two owner questions (section 8): their answers permit spend.

## 1. Evidence

- **The door.** `AiUsageService.trackAndComplete`, `trackAndStream` and `callAi` (`ai/ai-usage.service.ts`) run the
  rate limit and the credit check, call the gateway, then write the usage log row.
- **Labels.** Usage labels are free strings in `FEATURE_TASK_MAP`, `AI_CREDIT_COSTS` (`subscriptions/plans.ts`)
  and `SYSTEM_AI_FEATURES` (non-billable). `UNPRICED_ACKNOWLEDGED` (`plans.ts:220-233`) is a shrink-only debt list.
- **Census.** `git grep -n -E "\.(complete|streamComplete)\("` on non-test server source finds 30 direct sites in
  17 files. The names match the P443 RETURN; none is missing.
  - `business-genesis/`: `business-genesis.service.ts`, `genome-chat.service.ts`,
    `market-strategy-ai-generator.service.ts`
  - `call-tasks/call-script.service.ts`
  - `key-cortex/key-cortex-<name>.service.ts` for `command`, `document`, `evolution`, `flow-studio`, `insight`,
    `learning`, `legacy-insight`, `personality`, `phone`, `quality`, `suggestion`, `tool-loop`
  - `key-cortex/watchers/sentiment-watcher.service.ts`
- 16 sites are live; 14 have no caller in production code. Some live sites send an incomplete request: their calls
  may be unrecorded or recorded at zero cost. Details are in the private brief.
- The chat pipeline (`key-cortex/key-cortex-query-pipeline.service.ts`) is also direct on main. P443 owns it.
- **Two tables.** The usage service writes `AiUsageLog`. The gateway writes the cost table `LLMProviderCost`. A
  call through the door writes one row in each. A direct call writes no usage log row.
- **Main.** Spend for a cap is the usage log alone (`ai/model-gateway.service.ts:2043-2060`), so the caps do not
  cover direct calls. Cap enforcement at dispatch is checked in packet A's census. The unmerged P441 branch takes a
  `max` over both tables, which undercounts because they hold partly different rows (P441 review, minor 2).
- **Who it affects.** A business on a capped plan, one that set its own spend cap (D-400), and the platform.

## 2. Root cause

- **Code.** Metering lives in a wrapper service. Any caller may inject the gateway itself and skip the wrapper.
- **Process.** Nothing fails when a new caller skips it. `ai-usage-feature-coverage.spec.ts` reads only calls that
  already go through the door. No census sits on the gateway's own callers. The type check did not catch the incomplete requests.

## 3. Prior art inside the repo

- The door is the declared single point: "The one place an AI call is allowed or refused"
  (`ai/ai-usage.service.ts:485-503`).
- System work is decided in code: recorded, priced, not charged, not blocked by the allowance (`plans.ts:142-166`).
  A credit is "one user-visible AI action", not an inference call (`plans.ts:283-289`).
- Shrink-only census pattern: `ai/direct-provider-census.spec.ts`, `ai/strict-tool-caller-census.spec.ts`.
- **P443** meters the chat pipeline only. On its branch the pipeline injects the usage service as optional and
  falls back to the gateway at two places. So "the usage service is the only caller of the gateway" is not yet
  true there. If P443 R3 keeps the fallback, packet A's census finds 32 sites, not 30.
- **P444** (unmerged) adds a run budget, `maxModelCallsPerTurn`.
- **Rulings.** D-400: the business sets spend caps. D-402 (1), applied by analogy: no edits to Release 0 bound suites, and
  `ai/model-gateway.service.spec.ts` is bound. No ruling says who pays for background AI work (OQ-RND-P-02).

## 4. Prior art outside the repo

Usage limits are normally enforced at one choke point that every request crosses, not in each caller: the API
gateway pattern (https://microservices.io/patterns/apigateway.html), OWASP API4:2023
(https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/) and LLM proxies such as
LiteLLM (https://docs.litellm.ai/docs/proxy/users). So one seam; it need not be the gateway class.

## 5. Options

### 5.1 Where the seam goes

| Option | What | Cost | Risk |
| --- | --- | --- | --- |
| A. Wrap each caller | Each service injects the usage service. | M | Nothing stops the next direct caller. |
| B. Meter inside the gateway | The request carries a usage context. The gateway checks credits and writes the usage row. | L. It inverts a dependency. Metered sites write twice until all are changed. | A runtime refusal for a missing context breaks the gateway's spec. Release 0 binds that spec and D-402 (1) forbids editing it. |
| C. One door, enforced by a census (recommended) | The usage service is the only caller of the gateway. A shrink-only census fails on any other caller. The door passes a `usage` tag that the gateway copies into the cost row. | M. Reuses every existing table and rule. | The seam is enforced in CI, not at runtime. A dispatch with no tag logs an error and is stamped `usage: none`. |

One seam, yes. Inside the gateway class, no: the accounting lives one layer up and a bound suite pins the gateway.

### 5.2 Bounds that must exist whatever the owner answers (security review)

- **(a) A non-billable row needs an earlier credit check.** A call may be recorded as a non-billable system row
  only when a credit check passed earlier in the same request. The premise "the action that started it was
  charged" does not hold everywhere today. The cases are named in the private brief.
- **(b) A per-action cap on extra model calls.** The intended bound is the run budget of P444,
  `maxModelCallsPerTurn`. P444 is unmerged. Packet B depends on it or carries its own cap.
- **(c) A ceiling on background system work** that does not depend on the business having set a spend cap. Today
  the bound is a per-business rate limit. One background site
  has a per-run bound; it stays and is pinned (private brief).

Also to close: no optional injection of the usage service and no direct fallback; a member's refusal reaches the
user as 403 or 429, never 503; a dispatch with an incomplete request is refused. P443 R3 owns the stream row.

## 6. Recommendation (packets)

All wait for P443 R3 to merge. C2 also needs P441 on main. Order A, B, C.

**FU-KEY-DIRECT-GATEWAY-METERING-A: the census (guard first).** Server lane, size S. No behaviour change. **May
proceed once P443 R3 is merged; it needs no owner answer.**
- **RED:** new `apps/server/src/modules/ai/gateway-direct-caller-census.spec.ts`. With the TypeScript AST it finds
  every non-test call to `complete` or `streamComplete` on a property typed `ModelGatewayService`, outside
  `ai-usage.service.ts`. The matcher unwraps parentheses and `as` or `<>` casts on the receiver (some sites cast the
  injected gateway to `any`), and a RED case pins a receiver cast to `any`. The findings must equal the registry in a new `gateway-direct-caller-census.ts`, by file,
  method and count. At least one receiver must resolve. Fails on main: the registry does not exist.
- **GREEN:** the registry lands with the sites found: 30, or 32 if the pipeline fallback of P443 remains. It holds
  file, method and count only. A new caller fails. A removed caller whose entry stays fails. Proof per D-265.

**FU-KEY-DIRECT-GATEWAY-METERING-B: move the live sites behind the door.** Server lane, size M.
**Blocked** on OQ-RND-P-01 and OQ-RND-P-02, and on bound (b).
- **RED:** new `apps/server/src/modules/ai/direct-gateway-metering.spec.ts`, one case per live site listed in the
  private brief and one per site of the document service (kept, section 6 packet C), plus HTTP cases under `apps/server/test/` for member actions. It asserts:
  - member action: at the credit limit, a refusal and no gateway call; a normal call writes one usage row with its
    declared label; at HTTP a credit refusal is 403 and a rate refusal is 429, not 503;
  - a system row is written only after a credit check passed in the same request (bound a);
  - the per-action cap (bound b) and the background ceiling (bound c) refuse at their limits;
  - every site sends a complete request;
  - each service's `AiUsageService` parameter carries no `Optional` decorator.
- **GREEN:** each live site calls the usage service with its label. New labels join `FEATURE_TASK_MAP` and
  `AI_CREDIT_COSTS`, and `SYSTEM_AI_FEATURES` where the class allows. Two existing labels that B reuses,
  `marketing_strategy` and `opportunities`, sit in `UNPRICED_ACKNOWLEDGED`. B states whether each gets a weight or
  stays unpriced (part of OQ-RND-P-01). The registry shrinks to the dead entries.
- **Scope:** B does not touch the pipeline file; P443 owns it. No Release 0 bound file is edited. Proof: the new
  specs, `ai-usage-feature-coverage.spec.ts`, the plan specs and the type check.

**FU-KEY-DIRECT-GATEWAY-METERING-C: shrink the registry and reconcile the tables.** Server lane, size S to M.
- **C1 does not delete everything dead.** The KEY Cortex document service is pinned by Release 0 evidence.
  `apps/server/src/core/config/key-cortex-tenant-binding.spec.ts` (required cases in `key-cortex-tenant-binding.json`)
  reads its source and calls two of its methods. `ai-usage.service.spec.ts` (bound by
  `optional-services-fail-visibly.json`) constructs it. Unbound integration tests call a third method. D-402 (1)
  forbids editing bound suites. So that service is carved out: its sites are kept, never deleted, and packet B puts
  them behind the usage service together with the live sites (B's RED covers them by name, so a packet owns them). Only sites that no test reaches are deleted.
- **C1 RED:** the census spec gains "the registry is empty except entries with a named reason". **GREEN:** the
  unreached dead sites are deleted. `key-cortex-dead-routes-census.spec.ts` and `memory-path-census.spec.ts` pass.
- **C2 RED (after P441):** new `apps/server/src/modules/ai/spend-reconciliation.spec.ts`. Spend equals the
  cost-table total plus the usage rows not sent through the gateway. A "sum both" mutant and a "max" mutant both
  fail. **GREEN:** the door passes `usage: { feature, userId }`, the gateway copies it into the cost row, and the
  usage log marks each row `gateway` or `direct`. No schema change. The bound gateway spec is not edited.

**Rulings respected:** D-398, D-400, D-402 (1) and (2), D-388, D-378, D-17, D-265.

## 7. Guard

The direct-caller census of packet A, modelled on `ai/direct-provider-census.spec.ts` and
`ai/strict-tool-caller-census.spec.ts`. From packet C its registry is empty except entries with a named reason, so
any new direct caller fails CI. **Limits:** it resolves the receiver by the declared type of a constructor
parameter in the same file. It unwraps casts on the receiver, including a cast to `any`. It misses a gateway passed as an argument, held in an
inferred local, or reached by element access. The runtime stamp of C2 is the backstop.

## 8. Owner questions

Both recommended answers permit spend, so by the programme's standing rule neither is built as a default.

**OQ-RND-P-01 (one action, one charge).** Is a member's AI action charged once, however many model calls it takes?
Do `marketing_strategy` and `opportunities` get a credit weight, or stay unpriced?
Recommended answer: **yes, one charge**, as `plans.ts:283-289` defines a credit. Extra calls are system rows under
bounds (a) and (b). Both labels get weight 1.
*Permits spend: waits for the owner; blocks packet B.*

**OQ-RND-P-02 (background work at a limit).** At the plan credit limit, does background AI work keep running? Over
the spend cap the business set itself, does it stop?
Recommended answer: **keep running at the credit limit** (the code rule, `plans.ts:142-166`), under the ceiling of
bound (c), and **stop at the business's own spend cap** (D-400).
*Permits spend: waits for the owner; blocks packet B.*

## 9. Not verified

- Nothing was run. Dependency injection and what an incomplete request really does are read from the code only.
- "No caller in production code" rests on `git grep -w` of each method name. A computed name would be missed.
- Whether the document service can move behind the usage service with its bound specs green and unedited. If not,
  its entries stay in the registry with a named reason.
- Production volume and cost. P441, P443 and P444 were read on their branches and may change. Label names and
  the weight of 1 are proposals. Section 4 links are cited, not fetched.
