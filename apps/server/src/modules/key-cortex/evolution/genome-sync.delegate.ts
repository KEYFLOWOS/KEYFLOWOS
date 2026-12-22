import { Logger } from '@nestjs/common';
import { BusinessEventType } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { RedisService } from '../../../core/redis/redis.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import { KeyCortexGenomeBridgeService } from '../key-cortex-genome-bridge.service';
import { KeyCortexEventService } from '../key-cortex-event.service';
import type {
  DetectedPattern,
  GenomeDnaChange,
  LearningReport,
  RecommendationOutcome,
  UnifiedReport,
} from './evolution.types';

/**
 * Bidirectional KEY ↔ Business Genome sync, pattern reporting, and unified reporting delegate.
 */
export class EvolutionGenomeSyncDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiUsage: AiUsageService,
    private readonly logger: Logger,
    private readonly detectPatterns: (businessId: string) => Promise<DetectedPattern[]>,
    private readonly generateLearningReport: (businessId: string) => Promise<LearningReport>,
    private readonly genomeBridgeService?: KeyCortexGenomeBridgeService,
    private readonly eventService?: KeyCortexEventService,
  ) {}

  /**
   * Sync KEY's learned preferences and observations with the genome DNA system.
   *
   * Bidirectional sync:
   * 1. Push KEY's learned preferences to genome DNA (recommendation acceptance patterns)
   * 2. Pull genome DNA scores to influence KEY's recommendation weighting
   * 3. Create genome signals for significant patterns KEY detected
   * 4. Feed interaction outcomes to genome outcome learning
   *
   * @param businessId  The business ID to sync
   */
  async syncWithGenome(businessId: string): Promise<void> {
    if (!this.genomeBridgeService) {
      this.logger.warn(
        `[syncWithGenome] business=${businessId}: Genome bridge not available — skipping sync`,
      );
      return;
    }

    this.logger.log(`[syncWithGenome] Starting genome sync for business=${businessId}`);
    const syncStart = Date.now();

    try {
      // 1. Get KEY's latest preference profiles for all users
      const since = new Date();
      since.setDate(since.getDate() - 30);

      const interactions = await (this.prisma.client as any).keyEvolutionLog.findMany({
        where: {
          businessId,
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });

      // Compute aggregate acceptance rate by recommendation type
      const typeStats: Record<
        string,
        { accepted: number; rejected: number; ignored: number }
      > = {};
      for (const interaction of interactions) {
        const type = interaction.recommendationType;
        if (!typeStats[type]) {
          typeStats[type] = { accepted: 0, rejected: 0, ignored: 0 };
        }
        typeStats[type][
          interaction.userAction as 'accepted' | 'rejected' | 'ignored'
        ]++;
      }

      // Push to genome: update DNA scoring based on acceptance patterns
      for (const [recType, stats] of Object.entries(typeStats)) {
        const totalWithAction = stats.accepted + stats.rejected;
        if (totalWithAction > 5) {
          const acceptanceRate =
            totalWithAction > 0 ? stats.accepted / totalWithAction : 0;

          // Map recommendation types to DNA sections
          const dnaSection = this.mapRecommendationTypeToDnaSection(recType);

          // Update genome DNA via bridge
          await (this.genomeBridgeService as any).updateDnaScore(
            businessId,
            dnaSection,
            recType,
            Math.round(acceptanceRate * 100),
            `KEY observed ${Math.round(acceptanceRate * 100)}% acceptance rate for ${recType} recommendations over ${totalWithAction} interactions`,
          );

          this.logger.debug(
            `[syncWithGenome] Updated genome DNA: section=${dnaSection}, metric=${recType}, score=${Math.round(acceptanceRate * 100)}`,
          );
        }
      }

      // 2. Pull genome DNA to update KEY's internal scoring weights
      const genomeIntelligence =
        await (this.genomeBridgeService as any).getGenomeIntelligence(businessId);

      // Store genome DNA scores in Redis for the reasoning service to use
      await this.redis.setJson(
        `evolution:genome:dna:${businessId}`,
        {
          dnaScores: (genomeIntelligence as any).dnaScores,
          genomeStage: (genomeIntelligence as any).genomeStage,
          executiveReadiness: (genomeIntelligence as any).executiveReadiness,
          syncedAt: new Date().toISOString(),
        },
        3600,
      );

      // 3. Create genome signals for significant patterns
      const patterns = await this.detectPatterns(businessId);
      const significantPatterns = patterns.filter((p: any) => p.confidence > 0.75 && p.severity === 'high',
      );

      for (const pattern of significantPatterns) {
        await (this.genomeBridgeService as any).createSignal(
          businessId,
          {
            type: pattern.type as 'urgent' | 'warning' | 'opportunity' | 'info',
            message: pattern.description,
            module: 'key_cortex',
            severity: pattern.severity ?? 'medium',
            source: 'pattern_detection',
            metadata: {
              patternId: pattern.id,
              confidence: pattern.confidence,
              dataPoints: pattern.dataPoints,
              recommendation: pattern.recommendation,
            },
          },
        );
      }

      // 4. Feed interaction outcomes to genome outcome learning
      const outcomes = interactions
        .filter((i: any) => i.outcome !== null && i.outcome !== undefined)
        .map((i: any) => ({
          actionId: i.recommendationType,
          status: i.userAction === 'accepted' ? 'success' : i.userAction === 'rejected' ? 'failure' : 'skipped',
          description: `Query: "${i.query.substring(0, 100)}" -> Recommendation: "${i.recommendation.substring(0, 100)}"`,
          result: {
            userAction: i.userAction,
            outcome: i.outcome,
            outcomeValue: i.outcomeValue,
          },
          timestamp: i.createdAt,
        }));

      for (const outcome of outcomes) {
        await (this.genomeBridgeService as any).reportActionOutcome(
          businessId,
          outcome,
        );
      }

      const syncDuration = Date.now() - syncStart;

      // Log the sync event
      if (this.eventService) {
        await this.eventService.logEvent({
          businessId,
          type: BusinessEventType.SYSTEM_EVENT,
          module: 'key_cortex',
          source: 'KeyCortexEvolutionService',
          action: 'GENOME_SYNC_COMPLETE',
          payload: {
            dnaSectionsUpdated: Object.keys(typeStats).length,
            signalsCreated: significantPatterns.length,
            outcomesFed: outcomes.length,
            syncDurationMs: syncDuration,
          },
          correlationId: `sync_${Date.now()}`,
        });
      }

      this.logger.log(
        `[syncWithGenome] Genome sync complete for business=${businessId}: ${Object.keys(typeStats).length} DNA sections updated, ${significantPatterns.length} signals created, ${outcomes.length} outcomes fed in ${syncDuration}ms`,
      );
    } catch (error: any) {
      this.logger.error(
        `[syncWithGenome] Failed for business=${businessId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * Report a detected pattern to the genome as a signal.
   *
   * Creates a genome signal for the pattern. If the pattern is significant
   * (high confidence + high severity), also triggers a genome evolution
   * proposal. Creates evidence and logs the event.
   *
   * @param businessId  The business ID
   * @param pattern     The detected pattern to report
   */
  async reportPatternToGenome(
    businessId: string,
    pattern: DetectedPattern,
  ): Promise<void> {
    if (!this.genomeBridgeService) {
      this.logger.warn(
        `[reportPatternToGenome] Genome bridge not available — skipping pattern report`,
      );
      return;
    }

    this.logger.log(
      `[reportPatternToGenome] Reporting pattern ${pattern.id} (${pattern.type}) to genome for business=${businessId}`,
    );

    try {
      // 1. Create a genome signal for the pattern
      const signal = await (this.genomeBridgeService as any).createSignal(
        businessId,
        {
          type: pattern.type as 'urgent' | 'warning' | 'opportunity' | 'info',
          message: pattern.description,
          module: 'key_cortex_patterns',
          severity: pattern.severity ?? 'medium',
          source: 'pattern_detection',
          metadata: {
            patternId: pattern.id,
            confidence: pattern.confidence,
            dataPoints: pattern.dataPoints,
            timeRange: pattern.timeRange,
            recommendation: pattern.recommendation,
          },
        },
      );

      this.logger.debug(
        `[reportPatternToGenome] Created genome signal: ${signal.id}`,
      );

      // 2. If pattern is significant, trigger evolution proposal
      if (pattern.confidence > 0.8 && pattern.severity === 'high') {
        const proposal = await (this.genomeBridgeService as any).createEvolutionProposal(
          businessId,
          {
            title: `Pattern detected: ${pattern.description.substring(0, 80)}`,
            description: `KEY's pattern detection engine identified a significant ${pattern.type} pattern with ${Math.round(pattern.confidence * 100)}% confidence. ${pattern.dataPoints} data points support this finding. Recommendation: ${pattern.recommendation}`,
            source: 'key_cortex_pattern_detection',
            impact: pattern.type === 'revenue' ? 'high' : pattern.type === 'anomaly' ? 'high' : 'medium',
            evidenceIds: [signal.id],
            confidence: pattern.confidence,
          },
        );

        this.logger.log(
          `[reportPatternToGenome] Triggered evolution proposal: ${proposal.id} for pattern ${pattern.id}`,
        );
      }

      // 3. Create evidence
      await (this.genomeBridgeService as any).createEvidence(
        businessId,
        {
          type: 'pattern_detection',
          description: `KEY detected ${pattern.type} pattern: ${pattern.description}`,
          source: 'key_cortex',
          metadata: {
            patternId: pattern.id,
            confidence: pattern.confidence,
            severity: pattern.severity,
            recommendation: pattern.recommendation,
          },
        },
      );

      // 4. Log event
      if (this.eventService) {
        await this.eventService.logEvent({
          businessId,
          type: BusinessEventType.SYSTEM_EVENT,
          module: 'key_cortex',
          source: 'KeyCortexEvolutionService',
          action: 'PATTERN_REPORTED_TO_GENOME',
          payload: {
            patternId: pattern.id,
            patternType: pattern.type,
            confidence: pattern.confidence,
            severity: pattern.severity,
            signalId: signal.id,
          },
          correlationId: `pattern_${pattern.id}`,
        });
      }
    } catch (error: any) {
      this.logger.error(
        `[reportPatternToGenome] Failed for pattern ${pattern.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * Generate a unified learning report that combines KEY's learning
   * with the genome's evolution report.
   *
   * Shows how KEY's learning influenced genome DNA and vice versa.
   *
   * @param businessId  The business ID
   * @returns           Unified KEY + Genome learning report
   */
  async getGenomeLearningReport(businessId: string): Promise<UnifiedReport> {
    if (!this.genomeBridgeService) {
      this.logger.warn(
        `[getGenomeLearningReport] Genome bridge not available — returning KEY-only report`,
      );

      // Return a minimal report without genome data
      const keyReport = await this.generateLearningReport(businessId);

      return {
        businessId,
        generatedAt: new Date(),
        period: { start: new Date(keyReport.weekOf), end: new Date() },
        keyPreferences: {
          responseLength: keyReport.stats.totalInteractions > 0 ? 'medium' : 'unknown',
          preferredTone: 'professional',
          acceptanceRate: keyReport.stats.recommendationAcceptanceRate,
          totalInteractions: keyReport.stats.totalInteractions,
          activeRecommendationTypes: [],
        },
        genomeDnaChanges: [],
        recommendationOutcomes: [],
        patternDetections: keyReport.patterns,
        keyHighlights: keyReport.highlights,
        narrative: `${keyReport.narrative}\n\n(Genome integration is not currently active — this report shows KEY's learning only.)`,
        syncStatus: {
          lastSyncAt: null,
          genomeConnected: false,
          dnaSectionsSynced: 0,
          signalsCreated: 0,
        },
      };
    }

    this.logger.log(
      `[getGenomeLearningReport] Generating unified report for business=${businessId}`,
    );

    try {
      // 1. Get KEY's learning report
      const keyReport = await this.generateLearningReport(businessId);

      // 2. Get genome intelligence
      const genomeIntelligence =
        await (this.genomeBridgeService as any).getGenomeIntelligence(businessId);

      // 3. Get genome evolution history
      const genomeHistory =
        await (this.genomeBridgeService as any).getEvolutionHistory(businessId);

      // 4. Build genome DNA changes list
      const dnaChanges: GenomeDnaChange[] = [];
      if (genomeHistory?.changes) {
        for (const change of genomeHistory.changes) {
          dnaChanges.push({
            section: change.section ?? 'unknown',
            metric: change.metric ?? 'unknown',
            previousValue: change.previousValue ?? 0,
            currentValue: change.currentValue ?? 0,
            changePercent: change.previousValue
              ? ((change.currentValue - change.previousValue) /
                  change.previousValue) *
                100
              : 0,
            influencedBy: change.source ?? 'unknown',
            timestamp: change.timestamp
              ? new Date(change.timestamp)
              : new Date(),
          });
        }
      }

      // 5. Build recommendation outcomes
      const since = new Date();
      since.setDate(since.getDate() - 30);

      const interactions = await (this.prisma.client as any).keyEvolutionLog.findMany({
        where: {
          businessId,
          createdAt: { gte: since },
        },
      });

      const recTypeStats: Record<
        string,
        { suggested: number; accepted: number; rejected: number }
      > = {};
      for (const interaction of interactions) {
        const type = interaction.recommendationType;
        if (!recTypeStats[type]) {
          recTypeStats[type] = { suggested: 0, accepted: 0, rejected: 0 };
        }
        recTypeStats[type].suggested++;
        if (interaction.userAction === 'accepted') {
          recTypeStats[type].accepted++;
        } else if (interaction.userAction === 'rejected') {
          recTypeStats[type].rejected++;
        }
      }

      const recommendationOutcomes: RecommendationOutcome[] = Object.entries(
        recTypeStats,
      ).map(([type, stats]) => ({
        recommendationId: type,
        title: type,
        category: this.mapRecommendationTypeToDnaSection(type),
        timesSuggested: stats.suggested,
        timesAccepted: stats.accepted,
        timesRejected: stats.rejected,
        acceptanceRate:
          stats.suggested > 0 ? stats.accepted / stats.suggested : 0,
        genomeCorrelation: (genomeIntelligence as any).dnaScores[
          this.mapRecommendationTypeToDnaSection(type)
        ] ?? 0,
      }));

      // 6. Get sync status
      const lastSync = await this.redis.getJson<{
        syncedAt: string;
        dnaSectionsUpdated: number;
        signalsCreated: number;
      }>(`evolution:genome:lastSync:${businessId}`);

      // 7. Build highlights
      const highlights: string[] = [...keyReport.highlights];

      if (dnaChanges.length > 0) {
        const recentChanges = dnaChanges.filter((c: any) => c.timestamp > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        );
        if (recentChanges.length > 0) {
          highlights.push(
            `${recentChanges.length} genome DNA changes in the last 7 days`,
          );
        }
      }

      if ((genomeIntelligence as any).signals?.length > 0) {
        highlights.push(
          `${(genomeIntelligence as any).signals.length} active genome signals`,
        );
      }

      // 8. Generate unified narrative
      const narrativePrompt = `You are KEY, an AI business partner. Write a unified learning report that combines KEY's learning with genome evolution insights.

KEY's stats:
- ${keyReport.stats.totalInteractions} interactions this week
- ${Math.round(keyReport.stats.recommendationAcceptanceRate * 100)}% recommendation acceptance rate
- ${keyReport.patterns.length} patterns detected
- ${keyReport.stats.adjustmentsMade} self-tuning adjustments

Genome insights:
- Genome stage: ${(genomeIntelligence as any).genomeStage ?? 'unknown'}
- Executive readiness: ${(genomeIntelligence as any).executiveReadiness ?? 'N/A'}%
- DNA sections tracked: ${Object.keys((genomeIntelligence as any).dnaScores ?? {}).length}
- Active signals: ${(genomeIntelligence as any).signals?.length ?? 0}
- Recent DNA changes: ${dnaChanges.filter((c: any) => c.timestamp > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)).length}

Write 4-5 engaging paragraphs as KEY speaking directly to the business owner. Cover:
1. What KEY learned this week
2. How genome DNA evolved based on KEY's observations
3. What patterns were detected and shared with genome
4. Concrete improvements made
5. What to expect next

Be warm, specific, and insightful.`;

      const narrativeResponse = await this.aiUsage.trackAndComplete(businessId, undefined, 'synthesis-report', {
        taskCategory: 'content-generation',
        messages: [
          {
            role: 'system',
            content:
              'You are KEY, an AI business partner. Write a warm, engaging unified learning report in first person. Be specific about how KEY and the genome learned together.',
          },
          { role: 'user', content: narrativePrompt },
        ],
        maxTokens: 1200,
        temperature: 0.7,
      });

      const narrative =
        narrativeResponse.content?.trim() ??
        `${keyReport.narrative}\n\nGenome DNA is being actively tracked with ${Object.keys((genomeIntelligence as any).dnaScores ?? {}).length} sections. ${dnaChanges.length} DNA changes recorded to date.`;

      const report: UnifiedReport = {
        businessId,
        generatedAt: new Date(),
        period: { start: new Date(keyReport.weekOf), end: new Date() },
        keyPreferences: {
          responseLength: 'medium',
          preferredTone: 'professional',
          acceptanceRate: keyReport.stats.recommendationAcceptanceRate,
          totalInteractions: keyReport.stats.totalInteractions,
          activeRecommendationTypes: Object.keys(recTypeStats).slice(0, 5),
        },
        genomeDnaChanges: dnaChanges,
        recommendationOutcomes,
        patternDetections: keyReport.patterns,
        keyHighlights: highlights,
        narrative,
        syncStatus: {
          lastSyncAt: lastSync ? new Date(lastSync.syncedAt) : null,
          genomeConnected: true,
          dnaSectionsSynced: Object.keys(recTypeStats).length,
          signalsCreated: (genomeIntelligence as any).signals?.length ?? 0,
        },
      };

      this.logger.log(
        `[getGenomeLearningReport] Unified report generated for business=${businessId}: ${report.keyHighlights.length} highlights, ${report.genomeDnaChanges.length} DNA changes`,
      );

      return report;
    } catch (error: any) {
      this.logger.error(
        `[getGenomeLearningReport] Failed for business=${businessId}: ${error instanceof Error ? error.message : String(error)}`,
      );

      // Return a minimal fallback report
      const keyReport = await this.generateLearningReport(businessId);
      return {
        businessId,
        generatedAt: new Date(),
        period: { start: new Date(keyReport.weekOf), end: new Date() },
        keyPreferences: {
          responseLength: 'medium',
          preferredTone: 'professional',
          acceptanceRate: keyReport.stats.recommendationAcceptanceRate,
          totalInteractions: keyReport.stats.totalInteractions,
          activeRecommendationTypes: [],
        },
        genomeDnaChanges: [],
        recommendationOutcomes: [],
        patternDetections: keyReport.patterns,
        keyHighlights: keyReport.highlights,
        narrative: `${keyReport.narrative}\n\n(Genome data temporarily unavailable — showing KEY's learning only.)`,
        syncStatus: {
          lastSyncAt: null,
          genomeConnected: false,
          dnaSectionsSynced: 0,
          signalsCreated: 0,
        },
      };
    }
  }

  /**
   * Map a recommendation type to a genome DNA section.
   */
  private mapRecommendationTypeToDnaSection(recommendationType: string): string {
    const mapping: Record<string, string> = {
      sales: 'sales',
      revenue: 'sales',
      marketing: 'marketing',
      lead: 'marketing',
      operational: 'operations',
      operational_efficiency: 'operations',
      financial: 'finance',
      cost: 'finance',
      risk: 'risk',
      compliance: 'risk',
      customer: 'customer_success',
      support: 'customer_success',
      product: 'product',
      innovation: 'product',
      talent: 'talent',
      hiring: 'talent',
      strategy: 'strategy',
      growth: 'strategy',
    };

    // Try direct match first
    const directMatch = mapping[recommendationType.toLowerCase()];
    if (directMatch) return directMatch;

    // Try partial match
    for (const [key, value] of Object.entries(mapping)) {
      if (recommendationType.toLowerCase().includes(key)) {
        return value;
      }
    }

    return 'general';
  }

}
