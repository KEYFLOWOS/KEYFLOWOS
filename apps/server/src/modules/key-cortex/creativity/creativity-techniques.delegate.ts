import { Logger } from '@nestjs/common';
import { AiUsageService } from '../../ai/ai-usage.service';
import type {
  CreativeIdea,
  CreativityTechnique,
} from './creativity.types';
import { CreativityFallbacksDelegate, type EnrichIdeaFn } from './creativity-fallbacks';

/**
 * Structured ideation technique delegate (7 creative methodologies).
 */
export class CreativityTechniquesDelegate {
  constructor(
    private readonly aiUsage: AiUsageService,
    private readonly logger: Logger,
    private readonly analogyCompanies: Array<{ name: string; principles: string[] }>,
    private readonly enrichIdea: EnrichIdeaFn,
    private readonly extractBusinessElements: (context: Record<string, unknown>) => string[],
    private readonly selectRelevantTrends: (
      industry: string,
      count: number,
    ) => Array<{ name: string; description: string; timeframe: string }>,
    private readonly fallbacks: CreativityFallbacksDelegate,
  ) {}

  allTechniques(): CreativityTechnique[] {
    return ['combination', 'inversion', 'analogy', 'constraint_removal', 'extreme_users', 'trend_riding', 'problem_first'];
  }

  async runTechnique(
    technique: CreativityTechnique,
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    genomeInsights: string[],
    count: number,
  ): Promise<CreativeIdea[]> {
    switch (technique) {
      case 'combination':
        return this.techniqueCombination(prompt, businessId, businessContext, genomeInsights, count);
      case 'inversion':
        return this.techniqueInversion(prompt, businessId, businessContext, count);
      case 'analogy':
        return this.techniqueAnalogy(prompt, businessId, businessContext, count);
      case 'constraint_removal':
        return this.techniqueConstraintRemoval(prompt, businessId, businessContext, count);
      case 'extreme_users':
        return this.techniqueExtremeUsers(prompt, businessId, businessContext, count);
      case 'trend_riding':
        return this.techniqueTrendRiding(prompt, businessId, businessContext, count);
      case 'problem_first':
        return this.techniqueProblemFirst(prompt, businessId, businessContext, count);
      default:
        return [];
    }
  }

  /**
   * TECHNIQUE 1: COMBINATION
   * "What if we combined X + Y?"
   * Examples: Uber = taxis + smartphones, Netflix = movies + subscription
   */
  private async techniqueCombination(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    genomeInsights: string[],
    count: number,
  ): Promise<CreativeIdea[]> {
    const businessElements = this.extractBusinessElements(businessContext);

    const aiPrompt = `You are using the COMBINATION creativity technique.

PROMPT: ${prompt}

Business elements available:
${businessElements.join(', ')}

Genome insights:
${genomeInsights.slice(0, 5).join('\n')}

Generate ${count} ideas that combine TWO or more of these elements in novel ways.
Think: What unlikely combinations could create something new?

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Combined X + Y"
}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'creativity-combination',
        {
          messages: [{ role: 'user' as const, content: aiPrompt }],
        temperature: 0.85, maxTokens: 2500
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{
        title: string;
        description: string;
        category: string;
        novelty: number;
        feasibility: number;
        estimatedImpact: number;
        implementationSteps: string[];
        risks: string[];
        requiredResources: string[];
        inspiration: string;
      }>;

      return parsed.map((p) =>
        this.enrichIdea({ ...p, technique: 'combination', tags: ['combination', 'creative'] }, businessId),
      );
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return this.fallbacks.fallbackCombinationIdeas(businessId, prompt, businessElements);
    }
  }

  /**
   * TECHNIQUE 2: INVERSION
   * "What if we did the OPPOSITE?"
   * Examples: Netflix = no late fees, Dollar Shave Club = no retail
   */
  private async techniqueInversion(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    const currentApproach = (businessContext?.currentApproach as string) ?? (businessContext?.businessModel as string) ?? 'current approach';

    const aiPrompt = `You are using the INVERSION creativity technique.

PROMPT: ${prompt}
Current approach: ${currentApproach}

Generate ${count} ideas by doing the EXACT OPPOSITE of what is normally done.
Think: What if we removed the most important feature? What if we charged the opposite way?
What if we targeted the opposite customer?

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Opposite of: ${currentApproach}"
}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'creativity-inversion',
        {
          messages: [{ role: 'user' as const, content: aiPrompt }],
        temperature: 0.9, maxTokens: 2500
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{
        title: string;
        description: string;
        category: string;
        novelty: number;
        feasibility: number;
        estimatedImpact: number;
        implementationSteps: string[];
        risks: string[];
        requiredResources: string[];
        inspiration: string;
      }>;

      return parsed.map((p) => this.enrichIdea({ ...p, technique: 'inversion', tags: ['inversion', 'opposite'] }, businessId));
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return this.fallbacks.fallbackInversionIdeas(businessId, prompt, currentApproach as string);
    }
  }

  /**
   * TECHNIQUE 3: ANALOGY
   * "What would Amazon/Apple/Tesla do?"
   * Transfer patterns from one domain to another.
   */
  private async techniqueAnalogy(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    // Pick 3 random analogy companies
    const shuffled = [...this.analogyCompanies].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, 3);

    const ideas: CreativeIdea[] = [];

    for (const company of selected) {
      const aiPrompt = `You are using the ANALOGY creativity technique.

PROMPT: ${prompt}

Apply ${company.name}'s principles to this problem:
${company.principles.map((p) => `- ${p}`).join('\n')}

What would ${company.name} do? Generate ${Math.ceil(count / 3)} ideas.

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "What ${company.name} would do: ${company.principles.join(', ')}"
}]`;

      try {
        const response = await this.aiUsage.trackAndComplete(
          businessId,
          undefined,
          'creativity-analogy',
          {
            messages: [{ role: 'user' as const, content: aiPrompt }],
          temperature: 0.8, maxTokens: 2000
          },
        );

        const parsed = JSON.parse(response.content ?? '[]') as Array<{
          title: string;
          description: string;
          category: string;
          novelty: number;
          feasibility: number;
          estimatedImpact: number;
          implementationSteps: string[];
          risks: string[];
          requiredResources: string[];
          inspiration: string;
        }>;

        ideas.push(...parsed.map((p) => this.enrichIdea({ ...p, technique: 'analogy', tags: ['analogy', company.name] }, businessId)));
      } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        ideas.push(
          ...this.fallbacks.fallbackAnalogyIdea(businessId, company.name, company.principles),
        );
      }
    }

    return ideas;
  }

  /**
   * TECHNIQUE 4: CONSTRAINT REMOVAL
   * "What if money/time/technology were unlimited?"
   * Dream big, then scale back to reality.
   */
  private async techniqueConstraintRemoval(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    const constraints = ['money', 'time', 'technology', 'talent', 'market size', 'regulations'];

    const aiPrompt = `You are using the CONSTRAINT REMOVAL creativity technique.

PROMPT: ${prompt}

Imagine ALL these constraints were removed: ${constraints.join(', ')}.
You have unlimited resources. What would you build?

Generate ${count} unconstrained ideas, then note how each could be adapted
to work with realistic constraints.

Return JSON:
[{
  "title": "...",
  "description": "... (include unconstrained vision + realistic adaptation)",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Unconstrained: unlimited ${constraints[Math.floor(Math.random() * constraints.length)]}"
}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'creativity-constraint-removal',
        {
          messages: [{ role: 'user' as const, content: aiPrompt }],
        temperature: 0.95, maxTokens: 2500
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{
        title: string;
        description: string;
        category: string;
        novelty: number;
        feasibility: number;
        estimatedImpact: number;
        implementationSteps: string[];
        risks: string[];
        requiredResources: string[];
        inspiration: string;
      }>;

      return parsed.map((p) => this.enrichIdea({ ...p, technique: 'constraint_removal', tags: ['unconstrained', 'blue-sky'] }, businessId));
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return this.fallbacks.fallbackConstraintRemovalIdeas(businessId, prompt, count);
    }
  }

  /**
   * TECHNIQUE 5: EXTREME USERS
   * "What would a power user want? A first-timer?"
   * Design for the extremes, cover the middle.
   */
  private async techniqueExtremeUsers(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    const userTypes = [
      { name: 'power_user', description: 'Uses your product 10× per day, knows every feature, has complex workflows' },
      { name: 'first_timer', description: 'Never used your product before, easily confused, needs hand-holding' },
      { name: 'enterprise_buyer', description: 'CTO evaluating your product for 10,000 employees, needs compliance, security, SLAs' },
      { name: 'price_sensitive', description: 'Will switch for $5 cheaper, uses only free features' },
    ];

    const ideas: CreativeIdea[] = [];
    const perUserType = Math.ceil(count / userTypes.length);

    for (const userType of userTypes) {
      const aiPrompt = `You are using the EXTREME USERS creativity technique.

PROMPT: ${prompt}

Design for this extreme user: ${userType.name}
Description: ${userType.description}

Generate ${perUserType} ideas that would DELIGHT this specific user type.
Don't average — go to the extreme.

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Designed for ${userType.name}: ${userType.description}"
}]`;

      try {
        const response = await this.aiUsage.trackAndComplete(
          businessId,
          undefined,
          'creativity-extreme-users',
          {
            messages: [{ role: 'user' as const, content: aiPrompt }],
          temperature: 0.85, maxTokens: 2000
          },
        );

        const parsed = JSON.parse(response.content ?? '[]') as Array<{
          title: string;
          description: string;
          category: string;
          novelty: number;
          feasibility: number;
          estimatedImpact: number;
          implementationSteps: string[];
          risks: string[];
          requiredResources: string[];
          inspiration: string;
        }>;

        ideas.push(...parsed.map((p) => this.enrichIdea({ ...p, technique: 'extreme_users', tags: ['extreme-user', userType.name] }, businessId)));
      } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        ideas.push(this.fallbacks.fallbackExtremeUserIdea(businessId, userType.name, userType.description));
      }
    }

    return ideas;
  }

  /**
   * TECHNIQUE 6: TREND RIDING
   * "What emerging trends can we exploit?"
   * Ride the wave rather than swimming against it.
   */
  private async techniqueTrendRiding(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    // Select top 5 most relevant trends
    const industry = (businessContext?.industry as string) ?? 'general';
    const relevantTrends = this.selectRelevantTrends(industry, 5);

    const ideas: CreativeIdea[] = [];
    const perTrend = Math.ceil(count / relevantTrends.length);

    for (const trend of relevantTrends) {
      const aiPrompt = `You are using the TREND RIDING creativity technique.

PROMPT: ${prompt}

Ride this emerging trend: ${trend.name}
Description: ${trend.description}
Timeframe: ${trend.timeframe}

Generate ${perTrend} ideas for how this business can exploit this trend.
Be specific about HOW the trend creates opportunity.

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Riding trend: ${trend.name} (${trend.timeframe})"
}]`;

      try {
        const response = await this.aiUsage.trackAndComplete(
          businessId,
          undefined,
          'creativity-trend-riding',
          {
            messages: [{ role: 'user' as const, content: aiPrompt }],
          temperature: 0.8, maxTokens: 2000
          },
        );

        const parsed = JSON.parse(response.content ?? '[]') as Array<{
          title: string;
          description: string;
          category: string;
          novelty: number;
          feasibility: number;
          estimatedImpact: number;
          implementationSteps: string[];
          risks: string[];
          requiredResources: string[];
          inspiration: string;
        }>;

        ideas.push(...parsed.map((p) => this.enrichIdea({ ...p, technique: 'trend_riding', tags: ['trend', trend.name] }, businessId)));
      } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        ideas.push(this.fallbacks.fallbackTrendIdea(businessId, trend));
      }
    }

    return ideas;
  }

  /**
   * TECHNIQUE 7: PROBLEM FIRST
   * "What's the biggest unsolved customer problem?"
   * Start from pain, work backwards to solution.
   */
  private async techniqueProblemFirst(
    prompt: string,
    businessId: string,
    businessContext: Record<string, unknown>,
    count: number,
  ): Promise<CreativeIdea[]> {
    const aiPrompt = `You are using the PROBLEM-FIRST creativity technique.

PROMPT: ${prompt}

Instead of brainstorming solutions, first identify the DEEPEST, most
PAINFUL unsolved problems your customers face. Then generate solutions
for each problem.

Follow this structure:
1. What are customers complaining about most?
2. What do they WISH your product could do?
3. What workaround are they using instead?
4. What would make them cry tears of joy if solved?

Generate ${count} ideas — each solving a different deep problem.

Return JSON:
[{
  "title": "...",
  "description": "Problem: ...\nSolution: ...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0-1.0,
  "feasibility": 0.0-1.0,
  "estimatedImpact": 0.0-1.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "Solving: [the deep problem this addresses]"
}]`;

    try {
      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'creativity-problem-first',
        {
          messages: [{ role: 'user' as const, content: aiPrompt }],
        temperature: 0.85, maxTokens: 2500
        },
      );

      const parsed = JSON.parse(response.content ?? '[]') as Array<{
        title: string;
        description: string;
        category: string;
        novelty: number;
        feasibility: number;
        estimatedImpact: number;
        implementationSteps: string[];
        risks: string[];
        requiredResources: string[];
        inspiration: string;
      }>;

      return parsed.map((p) => this.enrichIdea({ ...p, technique: 'problem_first', tags: ['problem-first', 'customer-pain'] }, businessId));
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return this.fallbacks.fallbackProblemFirstIdeas(businessId, prompt, count);
    }
  }

}
