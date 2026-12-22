import { Logger } from '@nestjs/common';
import { BusinessEventType } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { RedisService } from '../../../core/redis/redis.service';
import { KeyCortexGenomeBridgeService } from '../key-cortex-genome-bridge.service';
import { KeyCortexEventService } from '../key-cortex-event.service';

/**
 * Genome DNA influence proposals and KEY behavioral adaptation delegate.
 */
export class EvolutionGenomeAdaptationDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly logger: Logger,
    private readonly genomeBridgeService?: KeyCortexGenomeBridgeService,
    private readonly eventService?: KeyCortexEventService,
  ) {}


  /**
   * Influence genome DNA by creating an evolution proposal based on
   * KEY's observations and reasoning.
   *
   * KEY's track record determines the confidence of the proposal:
   * - High acceptance rate → higher confidence
   * - Many interactions → higher confidence
   * - Recent patterns detected → contextual confidence
   *
   * @param businessId  The business ID
   * @param section     The DNA section to influence (e.g., 'sales', 'operations', 'risk')
   * @param adjustment  The proposed adjustment to the DNA scores
   */
  async influenceGenomeDna(
    businessId: string,
    section: string,
    adjustment: Record<string, unknown>,
  ): Promise<string> {
    if (!this.genomeBridgeService) {
      throw new Error(
        'Genome bridge service is not available — cannot influence DNA',
      );
    }

    this.logger.log(
      `[influenceGenomeDna] Creating DNA influence proposal: business=${businessId}, section=${section}`,
    );

    try {
      // Determine confidence based on KEY's track record
      const since = new Date();
      since.setDate(since.getDate() - 30);

      const interactions = await (this.prisma.client as any).keyEvolutionLog.findMany({
        where: {
          businessId,
          createdAt: { gte: since },
        },
      });

      const acceptedCount = interactions.filter((i: any) => i.userAction === 'accepted',
      ).length;
      const totalWithAction = interactions.filter((i: any) => i.userAction !== 'ignored',
      ).length;
      const acceptanceRate =
        totalWithAction > 0 ? acceptedCount / totalWithAction : 0;

      // Build confidence calculation
      let confidence = 0.5;
      if (acceptanceRate > 0.7) confidence += 0.2;
      else if (acceptanceRate > 0.5) confidence += 0.1;

      if (interactions.length > 100) confidence += 0.15;
      else if (interactions.length > 50) confidence += 0.1;
      else if (interactions.length > 20) confidence += 0.05;

      confidence = Math.min(0.95, confidence);

      // Build KEY's reasoning
      const reasoning = `KEY observed ${interactions.length} interactions with ${Math.round(acceptanceRate * 100)}% acceptance rate over the last 30 days. Based on pattern detection and preference learning, KEY recommends adjusting ${section} DNA: ${JSON.stringify(adjustment)}. KEY's track record confidence: ${Math.round(confidence * 100)}%.`;

      // Create genome evolution proposal
      const proposal = await (this.genomeBridgeService as any).createEvolutionProposal(
        businessId,
        {
          title: `KEY recommends ${section} DNA adjustment`,
          description: reasoning,
          source: 'key_cortex_dna_influence',
          impact: section === 'risk' ? 'high' : 'medium',
          evidenceIds: [],
          confidence,
          metadata: {
            proposedAdjustment: adjustment,
            keyAcceptanceRate: acceptanceRate,
            keyInteractionCount: interactions.length,
            section,
          },
        },
      );

      // Create evidence for the proposal
      await (this.genomeBridgeService as any).createEvidence(
        businessId,
        {
          type: 'dna_influence_proposal',
          description: reasoning,
          source: 'key_cortex',
          metadata: {
            proposalId: proposal.id,
            section,
            confidence,
            adjustment,
          },
        },
      );

      // Log event
      if (this.eventService) {
        await this.eventService.logEvent({
          businessId,
          type: BusinessEventType.GENOME_EVOLUTION,
          module: 'genome',
          source: 'KeyCortexEvolutionService',
          action: 'GENOME_DNA_INFLUENCE_PROPOSED',
          payload: {
            section,
            proposalId: proposal.id,
            confidence,
            acceptanceRate,
            interactionCount: interactions.length,
          },
          correlationId: `dna_${proposal.id}`,
        });
      }

      this.logger.log(
        `[influenceGenomeDna] Created DNA influence proposal: ${proposal.id} (confidence: ${Math.round(confidence * 100)}%)`,
      );

      return proposal.id;
    } catch (error: any) {
      this.logger.error(
        `[influenceGenomeDna] Failed for business=${businessId}, section=${section}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * Adapt KEY's behavior based on genome DNA scores.
   *
   * Reads genome DNA and adjusts KEY's recommendations:
   * - If sales DNA is low → be more aggressive with sales suggestions
   * - If operations DNA is high → focus on optimization
   * - If risk DNA is high → be more cautious
   * - If marketing DNA is low → suggest marketing improvements
   * - If finance DNA is high → focus on financial efficiency
   *
   * @param businessId  The business ID to adapt for
   */
  async adaptFromGenome(businessId: string): Promise<void> {
    if (!this.genomeBridgeService) {
      this.logger.warn(
        `[adaptFromGenome] Genome bridge not available — skipping adaptation`,
      );
      return;
    }

    this.logger.log(`[adaptFromGenome] Adapting KEY behavior for business=${businessId}`);

    try {
      // Get genome DNA scores
      const genomeIntelligence =
        await (this.genomeBridgeService as any).getGenomeIntelligence(businessId);

      const dnaScores = (genomeIntelligence as any).dnaScores ?? {};
      const adaptations: string[] = [];

      // Define adaptation rules based on DNA thresholds
      const adaptationsMade: Array<{
        dnaSection: string;
        score: number;
        action: string;
        reason: string;
      }> = [];

      // Sales DNA
      if (dnaScores['sales'] !== undefined && dnaScores['sales'] < 40) {
        const action = 'Increase sales suggestion frequency and urgency';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'sales',
          score: dnaScores['sales'],
          action,
          reason: `Sales DNA is low (${dnaScores['sales']}%) — business needs more aggressive sales focus`,
        });

        // Store adaptation in Redis for reasoning service to pick up
        await this.redis.setJson(
          `evolution:adaptation:${businessId}:sales`,
          {
            active: true,
            strategy: 'aggressive_sales',
            priority: 'high',
            dnaScore: dnaScores['sales'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      } else if (dnaScores['sales'] !== undefined && dnaScores['sales'] > 75) {
        const action = 'Focus on sales optimization and automation';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'sales',
          score: dnaScores['sales'],
          action,
          reason: `Sales DNA is high (${dnaScores['sales']}%) — business has strong sales, suggest optimizations`,
        });

        await this.redis.setJson(
          `evolution:adaptation:${businessId}:sales`,
          {
            active: true,
            strategy: 'optimization',
            priority: 'medium',
            dnaScore: dnaScores['sales'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      }

      // Operations DNA
      if (dnaScores['operations'] !== undefined && dnaScores['operations'] > 70) {
        const action = 'Focus on operational efficiency and process optimization';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'operations',
          score: dnaScores['operations'],
          action,
          reason: `Operations DNA is high (${dnaScores['operations']}%) — suggest operational improvements`,
        });

        await this.redis.setJson(
          `evolution:adaptation:${businessId}:operations`,
          {
            active: true,
            strategy: 'optimization',
            priority: 'high',
            dnaScore: dnaScores['operations'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      }

      // Risk DNA
      if (dnaScores['risk'] !== undefined && dnaScores['risk'] > 60) {
        const action = 'Be more cautious with recommendations; emphasize risk mitigation';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'risk',
          score: dnaScores['risk'],
          action,
          reason: `Risk DNA is high (${dnaScores['risk']}%) — business environment is risky, be cautious`,
        });

        await this.redis.setJson(
          `evolution:adaptation:${businessId}:risk`,
          {
            active: true,
            strategy: 'cautious',
            priority: 'high',
            dnaScore: dnaScores['risk'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      }

      // Marketing DNA
      if (dnaScores['marketing'] !== undefined && dnaScores['marketing'] < 35) {
        const action = 'Suggest marketing improvements and lead generation tactics';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'marketing',
          score: dnaScores['marketing'],
          action,
          reason: `Marketing DNA is low (${dnaScores['marketing']}%) — business needs marketing focus`,
        });

        await this.redis.setJson(
          `evolution:adaptation:${businessId}:marketing`,
          {
            active: true,
            strategy: 'aggressive_marketing',
            priority: 'high',
            dnaScore: dnaScores['marketing'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      }

      // Finance DNA
      if (dnaScores['finance'] !== undefined && dnaScores['finance'] > 70) {
        const action = 'Focus on financial efficiency and cost optimization';
        adaptations.push(action);
        adaptationsMade.push({
          dnaSection: 'finance',
          score: dnaScores['finance'],
          action,
          reason: `Finance DNA is high (${dnaScores['finance']}%) — suggest financial optimizations`,
        });

        await this.redis.setJson(
          `evolution:adaptation:${businessId}:finance`,
          {
            active: true,
            strategy: 'financial_optimization',
            priority: 'medium',
            dnaScore: dnaScores['finance'],
            adaptedAt: new Date().toISOString(),
          },
          86400,
        );
      }

      // Log adaptations
      for (const adaptation of adaptationsMade) {
        this.logger.log(
          `[adaptFromGenome] Adaptation: ${adaptation.dnaSection} (score=${adaptation.score}) → ${adaptation.action}`,
        );
      }

      // Persist adaptations to Prisma
      if (adaptationsMade.length > 0) {
        await (this.prisma.client as any).keyTuningLog.create({
          data: {
            businessId,
            adjustments: JSON.stringify(
              adaptationsMade.map((a: any) => ({
                parameter: `genome_adaptation_${a.dnaSection}`,
                oldValue: 'none',
                newValue: a.strategy,
                reason: a.reason,
              })),
            ),
            summary: `Genome-aware adaptations: ${adaptationsMade.map((a: any) => a.dnaSection).join(', ')}`,
          },
        });
      }

      // Log event
      if (this.eventService) {
        await this.eventService.logEvent({
          businessId,
          type: BusinessEventType.GENOME_EVOLUTION,
          module: 'genome',
          source: 'KeyCortexEvolutionService',
          action: 'GENOME_ADAPTATION_COMPLETE',
          payload: {
            adaptationsMade: adaptationsMade.length,
            dnaSections: adaptationsMade.map((a: any) => a.dnaSection),
          },
          correlationId: `adapt_${Date.now()}`,
        });
      }

      this.logger.log(
        `[adaptFromGenome] KEY behavior adapted for business=${businessId}: ${adaptationsMade.length} adaptations based on genome DNA`,
      );
    } catch (error: any) {
      this.logger.error(
        `[adaptFromGenome] Failed for business=${businessId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

}
