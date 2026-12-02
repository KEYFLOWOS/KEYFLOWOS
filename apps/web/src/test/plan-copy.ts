/**
 * PLAN-TABLE (D-160 plans, D-161 plancopy): what the web may not say about the
 * plans while KEY is switched off for v1 (KEY stage 1, Contained) and outbound
 * AI actions are pinned off (D-384, D-389).
 *
 * The server plan table (apps/server/src/modules/subscriptions/plans.ts) is the
 * source of the copy; plan-table.integration.test.ts refuses these phrases in
 * it. This list carries that same check onto the web pages that render plans
 * (/pricing, the billing tab and its plan comparison), plus the AI-action and
 * dormant-feature promises those pages used to carry and the plan table never
 * made. "Unlimited <limit>" is allowed: it is the plan table's own word for a
 * -1 limit (Unlimited invoices on FLOW is enforced as uncapped). Unlimited AI
 * is not: KEY credits on KEYFLOW are "Fair use".
 */
export const FORBIDDEN_PLAN_COPY: RegExp[] = [
  /autopilot/i,
  /unlimited\s+(ai|everything|credits?)/i,
  /all\s+ai\s+features/i,
  /copilot/i,
  /\bai\s+(business\s+advisor|next-best|cash\s+flow|command\s+hub|prompts?)/i,
  /\bai[- ]powered/i,
  /custom\s+ai/i,
  /predictive\s+revenue/i,
  /\bcommunity\b/i,
  /\beducation\b|masterclass/i,
  /\bmarketplace\b/i,
  /custom\s+branding/i,
  /custom\s+domain/i,
  /social\s+(posts?|scheduling)/i,
  /advanced\s+analytics/i,
  /10\s+expenses/i,
  // Round 2 (review PTW-1, PTW-2, PTW-4): the upgrade modal's and the billing
  // tab's own copy promised these, and no plan gives them. Card payments are
  // not a plan feature: every plan's store is cash and bank transfer (D-160),
  // WiPay and PayPal take the business's own credentials (D-105, D-138,
  // D-197), and PayPal cannot take TTD (D-106).
  /white[- ]label/i,
  /api\s+access/i,
  /advanced\s+automations?/i,
  /social\s+captions?/i,
  /all\s+plans\s+include[^.]*(wipay|paypal)/i,
];

/** Every forbidden pattern that matches `text`, with the matched words, for a readable failure. */
export function forbiddenPlanCopyIn(text: string): string[] {
  const hits: string[] = [];
  for (const re of FORBIDDEN_PLAN_COPY) {
    const m = text.match(re);
    if (m) hits.push(`${re} -> "${m[0]}"`);
  }
  return hits;
}
