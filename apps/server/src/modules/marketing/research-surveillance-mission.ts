/**
 * B08 — Deterministic Research & Market Surveillance Mission Runner (Benchmark-001 Workflow #13).
 *
 * Aggregates structured competitor/market observations into evidence-backed pricing,
 * service-gap, and campaign proposals ready for the owner's Morning Brief.
 * All strategic recommendations require explicit human approval (`requiresApproval: true`).
 *
 * Zero LLM calls (`llmCalls: 0`).
 */

export interface MarketObservation {
  readonly observationId: string;
  readonly competitorName: string;
  readonly offeringName: string;
  readonly observedPriceCents: number;
  readonly ourPriceCents: number;
  readonly averageRating?: number;
  readonly observedGapTag?: string;
}

export interface StrategicMissionProposal {
  readonly proposalId: string;
  readonly type: 'PRICING_REVIEW' | 'SERVICE_GAP_CAMPAIGN' | 'REPUTATION_ADVANTAGE';
  readonly headline: string;
  readonly evidenceIds: readonly string[];
  readonly deltaPct: number;
  readonly requiresApproval: true;
  readonly autoExecuted: false;
}

export interface ResearchSurveillanceReport {
  readonly businessId: string;
  readonly observationsAnalyzed: number;
  readonly proposals: readonly StrategicMissionProposal[];
  readonly llmCalls: 0;
}

export function runResearchSurveillanceMission(input: {
  businessId: string;
  observations: readonly MarketObservation[];
}): ResearchSurveillanceReport {
  const proposals: StrategicMissionProposal[] = [];

  for (const obs of input.observations) {
    if (obs.ourPriceCents > 0 && obs.observedPriceCents > 0) {
      const deltaPct = Math.round(((obs.ourPriceCents - obs.observedPriceCents) / obs.observedPriceCents) * 100);
      if (Math.abs(deltaPct) >= 15) {
        proposals.push({
          proposalId: `prop_price_${obs.observationId}`,
          type: 'PRICING_REVIEW',
          headline:
            deltaPct > 0
              ? `${obs.offeringName} is ${deltaPct}% above ${obs.competitorName} — review bundle value or pricing tier.`
              : `${obs.offeringName} is ${Math.abs(deltaPct)}% below ${obs.competitorName} — margin expansion opportunity.`,
          evidenceIds: [obs.observationId],
          deltaPct,
          requiresApproval: true,
          autoExecuted: false,
        });
      }
    }

    if (obs.observedGapTag && obs.observedGapTag.trim().length > 0) {
      proposals.push({
        proposalId: `prop_gap_${obs.observationId}`,
        type: 'SERVICE_GAP_CAMPAIGN',
        headline: `Targeted outreach opportunity on "${obs.observedGapTag.trim()}" where ${obs.competitorName} shows weakness.`,
        evidenceIds: [obs.observationId],
        deltaPct: 0,
        requiresApproval: true,
        autoExecuted: false,
      });
    }

    if (typeof obs.averageRating === 'number' && obs.averageRating > 0 && obs.averageRating <= 3.6) {
      proposals.push({
        proposalId: `prop_rep_${obs.observationId}`,
        type: 'REPUTATION_ADVANTAGE',
        headline: `${obs.competitorName} averages ${obs.averageRating.toFixed(1)}★ — highlight verified response times & recall care in local search.`,
        evidenceIds: [obs.observationId],
        deltaPct: 0,
        requiresApproval: true,
        autoExecuted: false,
      });
    }
  }

  return {
    businessId: input.businessId,
    observationsAnalyzed: input.observations.length,
    proposals,
    llmCalls: 0,
  };
}
