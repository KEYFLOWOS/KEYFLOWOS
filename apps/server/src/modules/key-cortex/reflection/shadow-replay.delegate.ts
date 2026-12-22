import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { ShadowReplayOptimizerService } from '../shadow-replay-optimizer.service';
import { loadLearnedPreferencesBlock } from '../learned-preferences-prompt';
import type { CandidateEvalFixture } from '../../product-analytics/friction-ledger.service';

/**
 * Wire 4 shadow-replay optimization & canary rollback sweep delegate.
 */
export class ReflectionShadowReplayDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: Logger,
    private readonly shadowReplay?: ShadowReplayOptimizerService,
  ) {}

  async runShadowReplayAndCanarySweep(businessId: string): Promise<{
    ran: boolean;
    canariesChecked: number;
    rolledBack: number;
    promoted: boolean;
    reason: string;
  }> {
    if (!this.shadowReplay) {
      return {
        ran: false,
        canariesChecked: 0,
        rolledBack: 0,
        promoted: false,
        reason: 'ShadowReplayOptimizerService not injected',
      };
    }

    let canariesChecked = 0;
    let rolledBack = 0;
    let promoted = false;

    try {
      const enabledVariants = await (this.prisma.client as any).promptVariant?.findMany?.({
        where: { businessId, enabled: true },
      });

      const variants: Array<{
        variantKey: string;
        promptTemplate: string;
        selectionRate: number;
        wins: number;
        losses: number;
      }> = Array.isArray(enabledVariants) ? enabledVariants : [];

      const established = variants.filter((v) => v.wins + v.losses >= 10 && v.selectionRate >= 0.5);
      const baselineWinRate =
        established.length > 0
          ? established.reduce((sum, v) => sum + v.wins / Math.max(1, v.wins + v.losses), 0) /
            established.length
          : 0.65;

      for (const v of variants) {
        if (v.selectionRate >= 0.5) continue;
        canariesChecked += 1;
        const res = await this.shadowReplay.checkCanaryRollback(
          businessId,
          v.variantKey,
          baselineWinRate,
        );
        if (res.rolledBack) rolledBack += 1;
      }

      const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
      const recentSignals = await (this.prisma.client as any).aiQualitySignal?.findMany?.({
        where: {
          businessId,
          signalType: 'wrong',
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });

      const fixtures: CandidateEvalFixture[] = [];
      if (Array.isArray(recentSignals)) {
        for (const sig of recentSignals) {
          const ctx = (sig.context && typeof sig.context === 'object' ? sig.context : {}) as Record<string, unknown>;
          const fx = ctx.candidateEvalFixture as CandidateEvalFixture | undefined;
          if (fx && typeof fx.expectedCorrection === 'string') {
            fixtures.push(fx);
          }
        }
      }

      if (fixtures.length >= 2) {
        const baselineVariant =
          variants.find((v) => v.variantKey === 'standard') ?? {
            variantKey: 'standard',
            promptTemplate: 'Answer clearly and concisely.',
          };
        const learnedBlock = await loadLearnedPreferencesBlock(this.prisma.client, businessId);
        const candidateKey = `standard:auto_${new Date().toISOString().slice(0, 10)}`;
        const candidateTemplate = [
          'Ground every response in verified Business Genome facts and learned preferences.',
          'Abstain and ask to confirm when supporting evidence is missing.',
          learnedBlock || 'Honor all approved tenant defaults for currency, tax, and tone.',
        ].join(' ');

        const verdict = await this.shadowReplay.evaluateAndPromoteVariant({
          businessId,
          baseline: {
            variantKey: baselineVariant.variantKey,
            promptTemplate: baselineVariant.promptTemplate,
          },
          candidate: {
            variantKey: candidateKey,
            promptTemplate: candidateTemplate,
          },
          graduatedFixtures: fixtures,
          promoteOnPass: true,
        });
        promoted = verdict.promoted;
      }

      return {
        ran: true,
        canariesChecked,
        rolledBack,
        promoted,
        reason: `Checked ${canariesChecked} canaries, rolledBack=${rolledBack}, fixtures=${fixtures.length}, promoted=${promoted}`,
      };
    } catch (err) {
      this.logger.warn(
        `[runShadowReplayAndCanarySweep] Failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        ran: false,
        canariesChecked,
        rolledBack,
        promoted,
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

}
