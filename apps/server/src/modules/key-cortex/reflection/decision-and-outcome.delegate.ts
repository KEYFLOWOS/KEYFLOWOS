import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { AiUsageService } from '../../ai/ai-usage.service';
import { KeyCortexGenomeBridgeService } from '../key-cortex-genome-bridge.service';
import type { DecisionOutcome, ReflectionInsight } from './reflection.types';

export type QuerySubsequentEventsFn = (
  businessId: string,
  after: Date,
) => Promise<Array<Record<string, unknown>>>;

/**
 * Reflection decision extraction, outcome evaluation, confidence calibration,
 * and reflection-insight generation delegate.
 */
export class ReflectionDecisionOutcomeDelegate {
  constructor(
    private readonly aiUsage: AiUsageService,
    private readonly genomeBridge: KeyCortexGenomeBridgeService,
    private readonly querySubsequentEvents: QuerySubsequentEventsFn,
    private readonly logger: Logger,
  ) {}

  async extractKeyDecisions(
    businessId: string,
    events: Array<Record<string, unknown>>,
  ): Promise<Array<Record<string, unknown>>> {
    // Filter for events that represent KEY decisions / recommendations
    const decisionEvents = events.filter((e) => {
      const type = ((e as { eventType?: string }).eventType ?? (e as { type?: string }).type ?? '').toLowerCase();
      return (
        type.includes('decision') ||
        type.includes('recommend') ||
        type.includes('action') ||
        type.includes('advice') ||
        type.includes('suggest') ||
        type.includes('insight')
      );
    });

    // If AI gateway available, use it to rank decisions by significance
    if (decisionEvents.length > 0) {
      try {
        const ranked = await this.aiRankDecisions(businessId, decisionEvents);
        return ranked.slice(0, 20); // Top 20 most significant
      } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        return decisionEvents.slice(0, 20);
      }
    }

    return decisionEvents;
  }

  private async aiRankDecisions(
    businessId: string,
    decisions: Array<Record<string, unknown>>,
  ): Promise<Array<Record<string, unknown>>> {
    const prompt = `You are KEY's reflection engine. Rank these decisions by their potential business impact (1 = most significant). Return ONLY a JSON array of indices in descending significance order.

Decisions:
${decisions.map((d, i) => `[${i}] ${JSON.stringify(d).slice(0, 200)}`).join('\n')}`;

    const response = await this.aiUsage.trackAndComplete(
      businessId,
      undefined,
      'reflection-rank',
      {
        messages: [{ role: 'user' as const, content: prompt }],
      temperature: 0.3, maxTokens: 500
      },
    );

    try {
      const indices = JSON.parse(response.content ?? '[]') as number[];
      return indices.map((i) => decisions[i]).filter(Boolean);
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return decisions;
    }
  }

  async evaluateDecisionOutcome(
    businessId: string,
    decision: Record<string, unknown>,
  ): Promise<DecisionOutcome> {
    const decisionId = (decision as { id?: string }).id ?? uuidv4();
    const description = JSON.stringify(decision).slice(0, 300);
    const actionType = ((decision as { eventType?: string }).eventType ?? (decision as { type?: string }).type ?? 'unknown') as string;
    const expectedOutcome = (decision as { expectedOutcome?: string }).expectedOutcome ?? 'unknown';
    const confidenceBefore = (decision as { confidence?: number }).confidence ?? 0.5;

    // Query subsequent events to measure actual outcome
    const subsequentEvents = await this.querySubsequentEvents(businessId, (decision as { createdAt?: Date }).createdAt ?? new Date());

    // Use AI to interpret outcome
    // Both the try and catch branches below assign these.
    let actualOutcome: string;
    let delta: number;

    try {
      const outcomePrompt = `Analyze whether this decision achieved its expected outcome.

Decision: ${description}
Expected: ${expectedOutcome}
Subsequent events: ${subsequentEvents.slice(0, 10).map((e) => JSON.stringify(e).slice(0, 150)).join('; ')}

Return JSON: { "actualOutcome": "string", "delta": number } where delta is -1 to +1.`;

      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'reflection-outcome',
        {
          messages: [{ role: 'user' as const, content: outcomePrompt }],
        temperature: 0.2, maxTokens: 300
        },
      );

      const result = JSON.parse(response.content ?? '[]') as { actualOutcome: string; delta: number };
      actualOutcome = result.actualOutcome;
      delta = Math.max(-1, Math.min(1, result.delta));
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Fallback: simple heuristic
      delta = this.heuristicOutcomeDelta(decision, subsequentEvents);
      actualOutcome = delta > 0.2 ? 'positive' : delta < -0.2 ? 'negative' : 'neutral';
    }

    // Adjust confidence based on outcome
    const confidenceAdjustment = delta * 0.1; // ±0.1 per outcome
    const confidenceAfter = Math.max(0.1, Math.min(0.99, confidenceBefore + confidenceAdjustment));

    return {
      decisionId,
      description,
      actionType,
      expectedOutcome,
      actualOutcome,
      confidenceBefore,
      confidenceAfter,
      delta,
      timeSinceDecisionMs: Date.now() - new Date((decision as { createdAt?: Date }).createdAt ?? Date.now()).getTime(),
    };
  }

  private heuristicOutcomeDelta(
    decision: Record<string, unknown>,
    subsequentEvents: Array<Record<string, unknown>>,
  ): number {
    // Simple heuristic: count positive vs negative subsequent events
    let positive = 0;
    let negative = 0;
    for (const e of subsequentEvents) {
      const sentiment = ((e as { sentiment?: string }).sentiment ?? (e as { outcome?: string }).outcome ?? '').toLowerCase();
      if (sentiment.includes('success') || sentiment.includes('positive') || sentiment.includes('up')) positive++;
      if (sentiment.includes('fail') || sentiment.includes('negative') || sentiment.includes('down')) negative++;
    }
    const total = positive + negative;
    return total === 0 ? 0 : (positive - negative) / total;
  }

  async updateConfidenceScores(
    businessId: string,
    outcomes: DecisionOutcome[],
  ): Promise<DecisionOutcome[]> {
    // Update confidence tracking in the genome bridge
    for (const outcome of outcomes) {
      // updateConfidence does not exist; updateDnaScore(businessId, section, score) is the real API.
      await this.genomeBridge.updateDnaScore(businessId, outcome.actionType, outcome.confidenceAfter).catch(() => {
        /* non-fatal */
      });
    }
    return outcomes;
  }

  async generateReflectionInsights(
    businessId: string,
    outcomes: DecisionOutcome[],
    confidenceUpdates: DecisionOutcome[],
  ): Promise<ReflectionInsight[]> {
    const insights: ReflectionInsight[] = [];

    // Generate insight for each significant outcome
    for (const outcome of outcomes) {
      if (Math.abs(outcome.delta) < 0.1) continue; // Skip neutral outcomes

      insights.push({
        id: uuidv4(),
        type: outcome.delta > 0 ? 'pattern' : 'risk',
        description: `${outcome.actionType}: ${outcome.description.slice(0, 200)} — outcome was ${outcome.actualOutcome} (delta: ${outcome.delta > 0 ? '+' : ''}${outcome.delta.toFixed(2)})`,
        confidence: Math.abs(outcome.delta),
        dataPoints: [outcome.decisionId],
        priority: Math.abs(outcome.delta) > 0.5 ? 'high' : 'medium',
        recommendedAction:
          outcome.delta > 0
            ? `Reinforce this approach: ${outcome.actionType}`
            : `Reconsider this approach: ${outcome.actionType}`,
        source: 'reflection',
        createdAt: new Date(),
      });
    }

    // Aggregate insight: overall trend
    if (outcomes.length > 0) {
      const avgDelta = outcomes.reduce((s, o) => s + o.delta, 0) / outcomes.length;
      insights.push({
        id: uuidv4(),
        type: avgDelta > 0 ? 'opportunity' : 'risk',
        description: `Overall decision trend: ${avgDelta > 0 ? 'improving' : 'declining'} (avg delta: ${avgDelta.toFixed(2)}) across ${outcomes.length} decisions`,
        confidence: Math.abs(avgDelta),
        dataPoints: outcomes.map((o) => o.decisionId),
        priority: Math.abs(avgDelta) > 0.3 ? 'high' : 'medium',
        recommendedAction: avgDelta > 0 ? 'Continue current strategy' : 'Consider strategic pivot',
        source: 'reflection-aggregate',
        createdAt: new Date(),
      });
    }

    // Store insights via insight service
    for (const insight of insights) {
      // KeyCortexInsightService has no storeInsight; insight persistence not implemented.
    }

    return insights;
  }

}
