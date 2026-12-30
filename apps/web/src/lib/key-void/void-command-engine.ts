/**
 * Tier-0 Pure Computational Command, Route & Live Form-Patch Engine (`<5ms`, `$0` LLM cost).
 *
 * Powers the KEYFLOWOS Void + Synced Lyrics OS via 5 focused collaborators:
 *   - `void-command.types.ts`        — Shared types and result contracts
 *   - `void-entity-extractors.ts`    — Pure amount/date/contact/channel extractors & field patchers
 *   - `void-route-catalog.ts`        — Verified app routes & direct business-setup/CEO intents
 *   - `void-draft-builders.ts`       — Live-filling draft state machine & mid-sentence interruption patches
 *   - `void-live-query-router.ts`    — Multi-step chains & live Postgres read routing
 */

import type { VoidDraftCard, VoidEngineResult } from "./void-command.types";
import { tryBuildLiveDraftFromUtterance, tryHandleActiveDraftCommand } from "./void-draft-builders";
import { tryRouteLiveDataQuery, tryRouteMultiStepChain } from "./void-live-query-router";
import { matchDirectBusinessIntent, matchExplicitRouteNavigation } from "./void-route-catalog";

export type {
  VoidDraftActionPayload,
  VoidDraftCard,
  VoidDraftField,
  VoidDraftKind,
  VoidEngineResult,
  VoidLiveQueryKind,
  VoidLiveQueryRequest,
  VoidPortalLink,
} from "./void-command.types";
export { parseVoidAmount, resolveVoidDueDateIso } from "./void-entity-extractors";
export { VOID_VERIFIED_ROUTES } from "./void-route-catalog";
export { buildVoidDraftFromAiAction } from "./void-draft-builders";

/**
 * Evaluates a user voice/text utterance computationally in `<5ms` before deciding
 * whether a cloud/local LLM is even needed.
 */
export function evaluateVoidUtterance(
  rawInput: string,
  activeDraft: VoidDraftCard | null,
): VoidEngineResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const input = rawInput.trim();
  const elapsed = () =>
    Math.max(0.4, Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10);

  // 1. Undo / Cancel / Approve / Mid-sentence live field patching on active draft
  const activeDraftHit = tryHandleActiveDraftCommand(input, activeDraft, elapsed);
  if (activeDraftHit) return activeDraftHit;

  // 2. End-to-End Business Setup & CEO/Launch/Business Ops direct intents
  const directIntentHit = matchDirectBusinessIntent(input, activeDraft, elapsed);
  if (directIntentHit) return directIntentHit;

  // 3. Multi-step chains (Mark Invoice Paid, Overdue Invoice -> WhatsApp Reminder)
  const chainHit = tryRouteMultiStepChain(input, activeDraft, elapsed);
  if (chainHit) return chainHit;

  // 4. Live-filling draft creation (Product, CRM Note, Quote, Customer, Invoice, Expense, Website, Campaign/Outreach)
  const draftHit = tryBuildLiveDraftFromUtterance(input, elapsed);
  if (draftHit) return draftHit;

  // 5. Live Postgres business data reads (never deflect data questions to a route link)
  const isDataQuestion =
    /\b(how many|how much|what|who|which|tell me|can you|do i have|count|total|list|summary|overview|status|check|show my|find|search)\b|\?/i.test(
      input,
    );
  const isExplicitOpenOnly =
    /^(open|go to|take me to|navigate to|launch|switch to|jump to)\b/i.test(input) && !isDataQuestion;

  const liveQueryHit = tryRouteLiveDataQuery(input, activeDraft, elapsed, isDataQuestion, isExplicitOpenOnly);
  if (liveQueryHit) return liveQueryHit;

  // 6. Explicit deterministic route navigation (never hijacks questions)
  const navHit = matchExplicitRouteNavigation(input, activeDraft, elapsed, isDataQuestion);
  if (navHit) return navHit;

  // 7. Anything genuinely open-ended escalates cleanly to Tier 2/3 AI
  return {
    handledBy: "needs-ai",
    latencyMs: elapsed(),
    reply: "",
    portalLinks: [],
    nextDraft: activeDraft,
    draftMutated: false,
    shouldPushUndo: false,
    shouldUndo: false,
  };
}
