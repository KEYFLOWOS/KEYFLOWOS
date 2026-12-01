import { Injectable } from '@nestjs/common';
import {
  CortexQuery,
  CortexProvider,
} from './key-cortex.types';
import {
  resolveCanonicalModelSelection,
  type AiMode,
  type AiPreferences,
  type TaskCategory,
} from '../ai/model-gateway.service';

/**
 * KeyCortexProviderSelectionService
 *
 * P441 (KEY-MODEL-REFRESH, D-342 Phase 2.1): delegates exclusively to the
 * single canonical model-selection seam (`resolveCanonicalModelSelection`) in
 * `model-gateway.service.ts` so there is never a second hardcoded model map
 * that can drift onto deprecated or retired models.
 */
@Injectable()
export class KeyCortexProviderSelectionService {
  /**
   * Select the optimal AI provider and verified active model based on query
   * characteristics and business preferences.
   */
  async selectProvider(
    query: CortexQuery,
    preferences: AiPreferences,
  ): Promise<{ provider: CortexProvider; model: string }> {
    const text = (query.text ?? '').toLowerCase();

    const isReasoning =
      /(?:analyze|reason|think|why|how\s+does|explain|compare|evaluate|assess)/i.test(
        text,
      );
    const isCreative =
      /(?:idea|creative|brainstorm|imagine|design|write|draft|compose)/i.test(
        text,
      );
    const isFast = query.stream === false && text.length < 100;
    const isBudget = Boolean((preferences as AiPreferences & { budgetMode?: boolean })?.budgetMode);

    let taskCategory: TaskCategory = 'general';
    if (isReasoning) {
      taskCategory = 'reasoning';
    } else if (isCreative) {
      taskCategory = 'creative';
    }

    const aiMode: AiMode =
      isBudget || isFast ? 'fast' : (preferences?.aiMode ?? 'balanced');

    return resolveCanonicalModelSelection({
      taskCategory,
      aiMode,
      explicitProvider: query.provider,
      preferredProvider: preferences?.preferredProvider,
    });
  }
}
