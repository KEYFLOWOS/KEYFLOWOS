import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import {
  MAX_DREAM_HYPOTHESES_PER_BUSINESS,
  type DreamHypothesis,
  type HypothesisStatus,
  type InsightPriority,
  type InsightType,
  type ReflectionInsight,
  type ReflectionSession,
  type WeeklyInsightReport,
} from './reflection.types';

/**
 * Dream-mode cross-source correlation, wild hypothesis generation, and
 * weekly synthesis insight reporting delegate.
 */
export class ReflectionDreamSynthesisDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiUsage: AiUsageService,
    private readonly dreamJournal: Map<string, DreamHypothesis[]>,
    private readonly persistHypothesisUpdate: (hypothesis: DreamHypothesis) => Promise<void>,
    private readonly logger: Logger,
  ) {}

  async getDreamJournal(businessId: string): Promise<ReflectionInsight[]> {
    const hypotheses = this.dreamJournal.get(businessId) ?? [];

    // Also query persisted hypotheses from the database
    const persistedHypotheses: Array<Record<string, unknown>> = []; // persistence not implemented (model absent from schema)

    const allHypotheses = [
      ...hypotheses.map((h) => ({ ...h, persisted: false })),
      ...(persistedHypotheses ?? []).map((h: Record<string, unknown>) => ({
        id: (h as { id: string }).id,
        description: (h as { description: string }).description,
        confidence: (h as { confidence: number }).confidence,
        status: (h as { status: HypothesisStatus }).status,
        createdAt: (h as { createdAt: Date }).createdAt,
        validatedAt: (h as { validatedAt?: Date }).validatedAt,
        evidenceFor: (h as { evidenceFor?: string[] }).evidenceFor,
        sources: (h as { sources: string[] }).sources,
        persisted: true,
      })),
    ];

    // Sort by createdAt descending
    allHypotheses.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return allHypotheses.map((h) => ({
      id: h.id,
      type: 'connection' as InsightType,
      description: h.description,
      confidence: h.confidence,
      dataPoints: h.sources ?? [],
      priority: (h.status === 'pending' ? 'medium' : h.status === 'confirmed' ? 'high' : 'low') as InsightPriority,
      recommendedAction:
        h.status === 'pending'
          ? 'Awaiting validation'
          : h.status === 'confirmed'
            ? 'Integrate into operational model'
            : 'Hypothesis rejected — archive',
      source: 'dream-journal',
      createdAt: h.createdAt,
      validatedAt: h.validatedAt,
      validationOutcome: h.status === 'confirmed' ? 'confirmed' : h.status === 'rejected' ? 'rejected' : null,
      persisted: h.persisted,
    }));
  }

  /**
   * Check whether a dream hypothesis was validated by real data.
   * Returns confirmation status + supporting evidence.
   */
  async validateHypothesis(
    businessId: string,
    hypothesisId: string,
  ): Promise<{ confirmed: boolean; evidence: string[] }> {
    this.logger.log(`[Hypothesis] Validating ${hypothesisId} for ${businessId}`);

    // Find the hypothesis
    const journal = this.dreamJournal.get(businessId) ?? [];
    let hypothesis = journal.find((h) => h.id === hypothesisId);

    // Check DB if not in memory
    if (!hypothesis) {
      const dbHypothesis = undefined; // persistence not implemented (model absent from schema)
      if (dbHypothesis) {
        hypothesis = {
          id: (dbHypothesis as Record<string, unknown>).id as string,
          description: (dbHypothesis as Record<string, unknown>).description as string,
          sources: (dbHypothesis as Record<string, unknown>).sources as string[],
          confidence: (dbHypothesis as Record<string, unknown>).confidence as number,
          creativityScore: 0.5,
          status: (dbHypothesis as Record<string, unknown>).status as HypothesisStatus,
          businessId,
          createdAt: (dbHypothesis as Record<string, unknown>).createdAt as Date,
          evidenceFor: (dbHypothesis as Record<string, unknown>).evidenceFor as string[],
          evidenceAgainst: (dbHypothesis as Record<string, unknown>).evidenceAgainst as string[],
        };
      }
    }

    if (!hypothesis) {
      throw new Error(`Hypothesis ${hypothesisId} not found for business ${businessId}`);
    }

    // Run validation against real data
    const evidence: string[] = [];
    let confirmed = false;

    /* Check each source for supporting evidence */
    // Per-source validation (validateHypothesisAgainstSource) was never
    // implemented. It contributes no evidence rather than inventing any.

    // If we found > 2 independent pieces of evidence, confirm
    if (evidence.length >= 2) {
      confirmed = true;
      hypothesis.status = 'confirmed';
      hypothesis.validatedAt = new Date();
      hypothesis.evidenceFor = evidence;
      await this.persistHypothesisUpdate(hypothesis);
      this.logger.log(`[Hypothesis] ✅ ${hypothesisId} CONFIRMED with ${evidence.length} evidence items`);
    } else if (evidence.length === 0) {
      // After enough time with no evidence, reject
      const ageDays = (Date.now() - hypothesis.createdAt.getTime()) / (1000 * 60 * 60 * 24);
      if (ageDays > 30) {
        hypothesis.status = 'rejected';
        await this.persistHypothesisUpdate(hypothesis);
        this.logger.log(`[Hypothesis] ❌ ${hypothesisId} REJECTED after ${ageDays.toFixed(0)} days with no evidence`);
      }
    }

    return { confirmed, evidence };
  }

  async storeDreamHypotheses(businessId: string, hypotheses: DreamHypothesis[], parentDreamId: string): Promise<void> {
    // Store in bounded per-business in-process journal (oldest entries evicted past cap).
    // D-257: new hypotheses are not written to KeyCortexMemory until T3 semantic memory ships.
    const existing = this.dreamJournal.get(businessId) ?? [];
    for (const h of hypotheses) {
      h.parentDreamId = parentDreamId;
    }
    const merged = [...existing, ...hypotheses].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const bounded =
      merged.length > MAX_DREAM_HYPOTHESES_PER_BUSINESS
        ? merged.slice(merged.length - MAX_DREAM_HYPOTHESES_PER_BUSINESS)
        : merged;
    this.dreamJournal.set(businessId, bounded);
  }

  async scheduleHypothesisVerification(businessId: string, hypothesisId: string): Promise<void> {
    // Schedule a verification check 7 days from now
    const verifyAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    this.logger.debug(`[Dream] Scheduled verification of ${hypothesisId} at ${verifyAt.toISOString()}`);

    // Store the scheduled verification (could use a job queue in production)
    // KeyCortexEventService logs events; it has no scheduler.
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE HELPERS — Synthesis Pipeline
     ═══════════════════════════════════════════════════════════════ */

  /**
   * Read back the week's reflection cycles.
   *
   * This returned a hardcoded empty array, so weekly synthesis consolidated
   * zero sessions forever while logging that it had consolidated them. It now
   * reads what persistSession actually wrote.
   */

  async checkValidatedHypotheses(businessId: string): Promise<DreamHypothesis[]> {
    const journal = this.dreamJournal.get(businessId) ?? [];
    const validated: DreamHypothesis[] = [];

    for (const hypothesis of journal) {
      if (hypothesis.status !== 'pending') continue;

      const { confirmed } = await this.validateHypothesis(businessId, hypothesis.id);
      if (confirmed) {
        validated.push(hypothesis);
      }
    }

    return validated;
  }

  async crossReferenceDataSources(businessId: string): Promise<Array<{ sourceA: string; sourceB: string; correlation?: number }>> {
    const sources = [
      'invoices',
      'support_tickets',
      'calendar_events',
      'tasks',
      'social_media',
      'website_traffic',
      'email_campaigns',
      'sales_conversion',
    ];

    const pairs: Array<{ sourceA: string; sourceB: string; correlation?: number }> = [];
    for (let i = 0; i < sources.length; i++) {
      for (let j = i + 1; j < sources.length; j++) {
        pairs.push({ sourceA: sources[i], sourceB: sources[j] });
      }
    }

    // If AI is available, compute correlation scores for each pair
    try {
      const dataPromises = pairs.map((pair) => this.fetchSourcePairData(businessId, pair.sourceA, pair.sourceB));
      await Promise.all(dataPromises);
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Proceed without correlations
    }

    return pairs;
  }

  private async fetchSourcePairData(
    businessId: string,
    sourceA: string,
    sourceB: string,
  ): Promise<{ sourceA: string; sourceB: string; correlation?: number }> {
    // Query both sources and compute a simple correlation
    const dataA = await this.querySource(businessId, sourceA);
    const dataB = await this.querySource(businessId, sourceB);

    const correlation = this.computeCorrelation(dataA, dataB);
    return { sourceA, sourceB, correlation };
  }

  private async querySource(businessId: string, source: string): Promise<number[]> {
    // Route to appropriate Prisma model based on source name
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days

    try {
      switch (source) {
        case 'invoices': {
          const invoices = await this.prisma.client.invoice.findMany({
            where: { businessId, createdAt: { gte: since } },
            select: { total: true, paidAt: true },
          });
          return invoices.map((i: { total: number | { toNumber(): number }; paidAt: Date | null }) => (i.paidAt ? 1 : 0) * Number(i.total));
        }
        case 'support_tickets': {
          const tickets = await this.prisma.client.supportTicket
            ?.findMany({ where: { businessId, createdAt: { gte: since } } })
            .catch(() => []);
          return (tickets ?? []).map((_: unknown, idx: number) => idx); // Count-based
        }
        case 'tasks': {
          const tasks = await this.prisma.client.task.findMany({
            where: { businessId, createdAt: { gte: since } },
            select: { status: true },
          });
          return tasks.map((t: { status: string }) => (t.status === 'completed' ? 1 : 0));
        }
        default:
          return [];
      }
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private computeCorrelation(a: number[], b: number[]): number | undefined {
    if (a.length < 3 || b.length < 3 || a.length !== b.length) return undefined;
    const n = a.length;
    const sumA = a.reduce((s, v) => s + v, 0);
    const sumB = b.reduce((s, v) => s + v, 0);
    const meanA = sumA / n;
    const meanB = sumB / n;

    let num = 0;
    let denA = 0;
    let denB = 0;
    for (let i = 0; i < n; i++) {
      const da = a[i] - meanA;
      const db = b[i] - meanB;
      num += da * db;
      denA += da * da;
      denB += db * db;
    }
    const denom = Math.sqrt(denA * denB);
    return denom === 0 ? 0 : num / denom;
  }

  async findNonObviousConnections(
    businessId: string,
    sourcePairs: Array<{ sourceA: string; sourceB: string; correlation?: number }>,
  ): Promise<Array<{ sources: string[]; observation: string; strength: number }>> {
    const connections: Array<{ sources: string[]; observation: string; strength: number }> = [];

    // Use AI to generate observations about cross-source patterns
    const prompt = `You are KEY's dream mode — a creative cross-domain pattern detector.
Given these data source correlations for a business, identify NON-OBVIOUS connections that a human might miss.

Correlations:
${sourcePairs.map((p) => `- ${p.sourceA} ↔ ${p.sourceB}: ${p.correlation?.toFixed(3) ?? 'unknown'}`).join('\n')}

Return a JSON array of observations. Each observation must be surprising and creative:
[{"sources": ["a", "b"], "observation": "What if...", "strength": 0.0-1.0}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'dream-connections',
        {
          messages: [{ role: 'user' as const, content: prompt }],
        temperature: 0.9, maxTokens: 1500
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{ sources: string[]; observation: string; strength: number }>;
      connections.push(...parsed.filter((c) => c.strength > 0.3));
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Fallback: generate heuristic connections
      connections.push(...this.generateHeuristicConnections(sourcePairs));
    }

    return connections;
  }

  private generateHeuristicConnections(
    sourcePairs: Array<{ sourceA: string; sourceB: string; correlation?: number }>,
  ): Array<{ sources: string[]; observation: string; strength: number }> {
    return sourcePairs
      .filter((p) => p.correlation !== undefined && Math.abs(p.correlation) > 0.3)
      .map((p) => ({
        sources: [p.sourceA, p.sourceB],
        observation: `Unusual correlation between ${p.sourceA} and ${p.sourceB} (r=${p.correlation?.toFixed(2)}) — possible hidden causal link`,
        strength: Math.abs(p.correlation ?? 0),
      }));
  }

  async generateWildHypotheses(
    businessId: string,
    connections: Array<{ sources: string[]; observation: string; strength: number }>,
  ): Promise<DreamHypothesis[]> {
    const hypotheses: DreamHypothesis[] = [];

    // Use AI to generate wild hypotheses from connections
    const prompt = `You are KEY's dream mode — generating wild but testable business hypotheses.

Observed connections:
${connections.map((c) => `- ${c.observation} (strength: ${c.strength.toFixed(2)})`).join('\n')}

Generate 3-5 wild hypotheses. Each should be:
- Creative and non-obvious
- Testable with data
- Potentially high-impact if true
- Low confidence (these are dreams, not facts)

Return JSON array:
[{"description": "...", "sources": ["..."], "confidence": 0.1-0.4, "creativityScore": 0.0-1.0}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'dream-hypotheses',
        {
          messages: [{ role: 'user' as const, content: prompt }],
        temperature: 0.95, maxTokens: 2000
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{
        description: string;
        sources: string[];
        confidence: number;
        creativityScore: number;
      }>;

      for (const h of parsed) {
        hypotheses.push({
          id: uuidv4(),
          description: h.description,
          sources: h.sources,
          confidence: Math.max(0.05, Math.min(0.4, h.confidence)),
          creativityScore: Math.max(0, Math.min(1, h.creativityScore)),
          status: 'pending',
          businessId,
          createdAt: new Date(),
        });
      }
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Fallback hypotheses based on connections
      for (const connection of connections.slice(0, 5)) {
        hypotheses.push({
          id: uuidv4(),
          description: `Hypothesis: ${connection.observation}`,
          sources: connection.sources,
          confidence: 0.2,
          creativityScore: connection.strength,
          status: 'pending',
          businessId,
          createdAt: new Date(),
        });
      }
    }

    return hypotheses;
  }

  async updateUserPreferenceModel(businessId: string, sessions: ReflectionSession[]): Promise<string[]> {
    const updates: string[] = [];

    // Analyze patterns across sessions to infer preferences
    const allInsights = sessions.flatMap((s) => s.insights);
    const positiveInsights = allInsights.filter((i) => i.type === 'opportunity' || i.type === 'pattern');
    const riskInsights = allInsights.filter((i) => i.type === 'risk' || i.type === 'anomaly');

    if (positiveInsights.length > riskInsights.length * 2) {
      updates.push('User prefers optimistic framing — KEY should lead with opportunities');
    } else if (riskInsights.length > positiveInsights.length * 2) {
      updates.push('User prefers risk-aware framing — KEY should lead with warnings');
    }

    // Update genome bridge with preference inferences
    for (const update of updates) {
      // No updatePreference; updateDnaScore takes a numeric score, not this object.
    }

    return updates;
  }

  async generateWeeklyInsightReport(businessId: string, sessions: ReflectionSession[]): Promise<WeeklyInsightReport> {
    const allInsights = sessions.flatMap((s) => s.insights);
    const uniqueTypes = [...new Set(allInsights.map((i) => i.type))];

    // Rank insights by confidence × priority
    const rankedInsights = [...allInsights].sort((a, b) => {
      const scoreA = a.confidence * this.priorityWeight(a.priority);
      const scoreB = b.confidence * this.priorityWeight(b.priority);
      return scoreB - scoreA;
    });

    const report: WeeklyInsightReport = {
      period: this.formatWeekPeriod(sessions[0]?.startedAt ?? new Date()),
      totalReflections: sessions.filter((s) => s.type === 'reflection').length,
      totalDreams: sessions.filter((s) => s.type === 'dream').length,
      hypothesesGenerated: this.dreamJournal.get(businessId)?.length ?? 0,
      hypothesesValidated: 0, // computed below
      topInsights: rankedInsights.slice(0, 10),
      userPreferenceUpdates: [],
      dnaProposals: [],
    };

    // Count validated hypotheses
    const journal = this.dreamJournal.get(businessId) ?? [];
    report.hypothesesValidated = journal.filter((h) => h.status === 'confirmed').length;

    // Generate AI summary if available
    try {
      const prompt = `Summarize these weekly insights into 3 key takeaways:
${report.topInsights.slice(0, 5).map((i) => `- ${i.description}`).join('\n')}`;
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'synthesis-report',
        {
          messages: [{ role: 'user' as const, content: prompt }],
        temperature: 0.5, maxTokens: 800
        },
      );
    } catch (err) { this.logger.warn(`[key-cortex-reflection.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Proceed without AI summary
    }

    return report;
  }

  private priorityWeight(p: InsightPriority): number {
    switch (p) {
      case 'critical':
        return 4;
      case 'high':
        return 3;
      case 'medium':
        return 2;
      case 'low':
        return 1;
    }
  }

  private formatWeekPeriod(date: Date): string {
    const end = new Date(date);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    return `${start.toISOString().split('T')[0]} to ${end.toISOString().split('T')[0]}`;
  }

  async proposeDnaEvolution(businessId: string, report: WeeklyInsightReport): Promise<string[]> {
    const proposals: string[] = [];

    // Propose DNA changes based on insights
    if (report.topInsights.some((i) => i.type === 'risk' && i.confidence > 0.7)) {
      proposals.push('Increase risk-aversion parameter in decision DNA');
    }

    if (report.topInsights.some((i) => i.type === 'opportunity' && i.confidence > 0.7)) {
      proposals.push('Increase opportunity-seeking parameter in decision DNA');
    }

    if (report.hypothesesValidated > 2) {
      proposals.push('Elevate dream-mode creativity score — recent validation rate is high');
    }

    // Store proposals via genome bridge
    for (const proposal of proposals) {
      // createEvolutionProposal(businessId, input) has a different shape; not wired.
    }

    return proposals;
  }
}
