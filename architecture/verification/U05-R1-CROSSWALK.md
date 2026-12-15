# U05-R1 Remediation Crosswalk & Independent Review Package (LC-D40a)

> **Constitutional Closure Status:** `OPEN_PENDING_INDEPENDENT_REVIEW`
> Per the U05-R1 Remediation Order Closure Rule, the implementing agent does **not** certify constitutional closure of `U05`, `U05-R1`, or `D-03`. A separate independent reviewer must validate this evidence package and CI outcomes before closure.

## Candidate Provenance

| Field | Value |
|---|---|
| Authority | `LC-D40a` — U05-R1 Remediation Order |
| Audited Merge Baseline (PR #644) | `fe0e6a6091f3078f68183678168d5bb61c56dd56` |
| Rebased `origin/main` Base | `23851495b` (includes Stage 2 PRs `#648–#654`) |
| Candidate Code Commit SHA | `b61678496aa0555e985df5e90a20957ba5c2da1a` |
| Branch | `u05-r1/deterministic-first-model-auth` |
| Machine-Readable Evidence Bundle | [`U05-R1-EVIDENCE-BUNDLE.json`](./U05-R1-EVIDENCE-BUNDLE.json) |

## Preserved Beneficial De-LLM Conversions (Wave 1)

All six deterministic engines remain preserved and enhanced with real DB inputs, tenant timezone awareness, unbiased statistical calculations, and zero static `llmCalls` counters:

1. `bookings_schedule_optimizer` (`apps/server/src/modules/bookings/bookings-ai.service.ts`)
2. `bookings_no_show_predictor` (`apps/server/src/modules/bookings/bookings-ai.service.ts`)
3. `bookings_revenue_insights` (`apps/server/src/modules/bookings/bookings-ai.service.ts`)
4. `commerce_revenue_analysis` (`apps/server/src/modules/commerce/commerce-ai.service.ts`)
5. `commerce_pricing_suggestion` (`apps/server/src/modules/commerce/commerce-ai.service.ts`)
6. `commerce_cashflow_forecast` (`apps/server/src/modules/commerce/commerce-ai.service.ts`)

## 20-Step Mandatory Execution Crosswalk

| Step | Requirement | Primary Implementation Files | Verification Evidence | Status |
|---|---|---|---|---|
| 1 | Pin PR #644 (`fe0e6a60...`) & diff vs `main` | `U05-R1-EVIDENCE-BUNDLE.json` | Git baseline diff & provenance record | VERIFIED |
| 2 | Exhaustive provider SDK, HTTP, local, streaming, worker & adapter census | `scripts/ci/u05-r1-model-auth-ast.spec.mjs` | 11 provider/transport files + 190 dispatch sites; `AST-01`, `direct-provider-census.spec.ts` | VERIFIED |
| 3 | Canonical operation registry covering every discovered invocation | `apps/server/src/core/ai/llm-mechanism-registry.ts` | 191 frozen null-prototype entries (16 `DETERMINISTIC_ONLY`, 88 `DETERMINISTIC_FIRST_LLM_FALLBACK`, 76 `LLM_BOUNDED`, 11 `MODALITY_BOUNDED`); `AST-02` | VERIFIED |
| 4 | Mandatory operation identity at compile time & runtime | `model-gateway.service.ts`, `ai-usage.service.ts`, `metered-ai-gateway.facade.ts` | `apps/server tsc --noEmit` (**0 errors**), `apps/voice-agent tsc --noEmit` (**0 errors**), `ADV-01`, `ADV-02` | VERIFIED |
| 5 | Replace default-allow with default-deny | `llm-mechanism-registry.ts`, `model-authorization-policy.ts` | `ADV-03`, `ADV-04`, `ADV-05`, `ai-usage.service.spec.ts` (unregistered `unknown_feature` denied fail-closed) | VERIFIED |
| 6 | Bind operation identity to trusted server-side definitions; eliminate caller overrides | `model-authorization-policy.ts` (`TRUSTED_OPERATION_SEAL`), `ai-usage.service.ts` | `ADV-06`, `ADV-07`, `ADV-08`, `MUT-05` | VERIFIED |
| 7 | Explicit eligibility & machine-verifiable escalation evidence | `model-authorization-policy.ts` (`validateEscalationEvidence`, `computeInputDigest`) | `ADV-09..ADV-13` | VERIFIED |
| 8 | Consolidate `complete`, `streamComplete`, `completeMetered`, `callAi`, `trackAndComplete`, `trackAndStream` | `model-gateway.service.ts`, `ai-usage.service.ts`, `metered-ai-gateway.facade.ts` | `ADV-14..ADV-16`, `AST-03` | VERIFIED |
| 9 | Distinct modality policies for vision, embeddings, speech, realtime voice & diagnostics | `model-authorization-policy.ts`, `ai-usage.service.ts`, `key-cortex-{document,voice}.service.ts`, `elevenlabs-voice.provider.ts`, `realtime-bridge.service.ts`, `livekit.service.ts`, `diagnostics.service.ts`, `apps/voice-agent/src/{key-switch,main}.ts` | `ADV-22..ADV-28` | VERIFIED |
| 10 | `LLM_DISABLED` across all LLM paths + `ALL_MODEL_EGRESS_DISABLED` isolation | `apps/server/src/core/config/env.ts`, `.env.example`, `model-authorization-policy.ts` | `ADV-17`, `ADV-18`, `ADV-25`, `ADV-28`, `env-documented.spec.ts`, Step 17 live HTTP | VERIFIED |
| 11 | Bind tenant identity, actor authority, operation identity, input digest & budget | `model-authorization-policy.ts` (`MODEL_AUTH_GRANT_SEAL`) | `ADV-19..ADV-21`, Step 17 cross-tenant HTTP `403` | VERIFIED |
| 12 | Prevent provider retries & fallbacks from bypassing policy | `model-gateway.service.ts` (`isConstitutionalPolicyDenial` in all catch blocks) | `ADV-29`, `ADV-30`, `MUT-06` | VERIFIED |
| 13 | Correct financial, statistical & scheduling input deficiencies | `bookings-ai.service.ts`, `commerce-ai.service.ts` | `ADV-31..ADV-34`, Step 17 real Postgres 16 calculations | VERIFIED |
| 14 | Resolve E09 rolling-window circuit breaker regression | `packages/shared/src/deterministic/circuit-breaker.ts`, `apps/server/src/core/utils/circuit-breaker.ts` | `ADV-35`, `ADV-36`, `u05-llm-escalation-and-de-llm.spec.ts` | VERIFIED |
| 15 | Implement all 36 adversarial acceptance cases | `apps/server/src/modules/ai/u05-r1-adversarial-acceptance.spec.ts` | **37/37 PASS** (`ADV-01..ADV-36` + registry structural guard) | VERIFIED |
| 16 | AST-based enforcement & mutation-negative controls | `scripts/ci/u05-r1-model-auth-ast.spec.mjs`, `.github/workflows/ci-cd.yml` | **9/9 PASS** (`AST-01..03`, `MUT-01..06`); **144/144 PASS** across all CI architecture censuses | VERIFIED |
| 17 | Real application journeys on migrated DB + actual API routes + independent egress monitor | PostgreSQL 16.16 (48/48 Prisma migrations), live `apps/server/dist/main.js`, out-of-band Node `--import` egress hook | **19/19 PASS**; independent monitor observed `httpRequestsObserved >= 15`, `externalAttempts: 0`, `externalSuccesses: 0`; negative-control self-test detected external probe | VERIFIED |
| 18 | Investigate & resolve failed required journey specs in E2E run `49602709217` | `plans.ts` (`FREE.limits.warehouses: 0 -> 1`), `g-sell-online.spec.ts`, `settings/business/{page,use-business-settings}.ts`, `pipeline-tab-content.tsx` (`defaultQuickMode={false}`) | All 34/34 run failures root-caused (31 warehouse limit, 2 VAT field, 1 mobile full form); verified via unit (21/21 web) + live Postgres 16 API; full Playwright E2E awaits PR CI run | REMEDIATED_AWAITING_CI_PLAYWRIGHT |
| 19 | Machine-readable evidence bundle bound to candidate commit SHA | `U05-R1-EVIDENCE-BUNDLE.json`, `U05-R1-CROSSWALK.md` | Bound to `b61678496aa0555e985df5e90a20957ba5c2da1a` | VERIFIED |
| 20 | Submit candidate for independent review before constitutional closure | GitHub PR on `KEYFLOWOS/KEYFLOWOS` | Awaiting independent reviewer validation | OPEN_PENDING_INDEPENDENT_REVIEW |

## Remaining Limitations & Unresolved Items (Honest Disclosure)

1. **`LIM-01` (Governance):** `U05`, `U05-R1`, and `D-03` remain explicitly **OPEN** pending independent review.
2. **`LIM-02` (CI Playwright Confirmation):** All three root causes behind the 34 failures in E2E run `49602709217` are remediated and verified in unit + live PostgreSQL 16 HTTP API tests, but full browser Playwright execution across all 18 journey specs awaits the GitHub Actions CI run on this PR.
3. **`LIM-03` (Full Test Typecheck Shards):** Full 11-shard `apps/server run typecheck:tests` exceeded the local 7.8 GiB VM RAM envelope and will execute on GitHub Actions CI runners (`apps/server tsc --noEmit`, `apps/voice-agent tsc --noEmit`, and ESLint all passed locally with 0 errors).
4. **`LIM-04` (Subsequent De-LLM Waves):** 162 bounded LLM operations remain eligible when valid machine-verifiable `escalationEvidence` is supplied; future deterministic migrations remain tracked in subsequent waves.
