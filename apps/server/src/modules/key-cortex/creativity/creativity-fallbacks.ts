import type {
  CreativeIdea,
  CreativityTechnique,
} from './creativity.types';

export type EnrichIdeaFn = (
  partial: {
    title: string;
    description: string;
    category?: string;
    novelty?: number;
    feasibility?: number;
    estimatedImpact?: number;
    implementationSteps?: string[];
    risks?: string[];
    requiredResources?: string[];
    inspiration?: string;
    technique: CreativityTechnique;
    tags?: string[];
  },
  businessId: string,
  sessionId?: string,
) => CreativeIdea;

/**
 * Deterministic fallback idea, strategy, and lateral-reframe generators when
 * LLM ideation returns empty or unavailable results.
 */
export class CreativityFallbacksDelegate {
  constructor(private readonly enrichIdea: EnrichIdeaFn) {}

  fallbackCombinationIdeas(businessId: string, prompt: string, elements: string[]): CreativeIdea[] {
    if (elements.length < 2) return [];

    const ideas: CreativeIdea[] = [];
    for (let i = 0; i < Math.min(elements.length - 1, 3); i++) {
      const a = elements[i];
      const b = elements[i + 1];
      ideas.push(
        this.enrichIdea(
          {
            title: `Combine ${a} + ${b}`,
            description: `What if we integrated ${a} directly with ${b}? This combination could create a unique value proposition that neither element provides alone. Inspired by: ${prompt}`,
            category: 'product',
            novelty: 0.6,
            feasibility: 0.5,
            estimatedImpact: 0.6,
            implementationSteps: [`Map ${a} and ${b} integration points`, 'Build prototype integration', 'Test with 5 customers', 'Measure combined value metric', 'Scale if validated'],
            risks: ['Integration complexity', 'May cannibalize existing usage'],
            requiredResources: ['Engineering: 2-3 weeks', 'Design: 1 week'],
            inspiration: `Combination: ${a} + ${b}`,
            technique: 'combination',
            tags: ['combination', a, b],
          },
          businessId,
        ),
      );
    }
    return ideas;
  }

  fallbackInversionIdeas(businessId: string, prompt: string, currentApproach: string): CreativeIdea[] {
    return [
      this.enrichIdea(
        {
          title: `The Opposite: No ${currentApproach}`,
          description: `What if we completely eliminated ${currentApproach} and did the opposite? Instead of pushing, we pull. Instead of charging, we give away. Inspired by: ${prompt}`,
          category: 'strategy',
          novelty: 0.75,
          feasibility: 0.25,
          estimatedImpact: 0.7,
          implementationSteps: ['Define the exact opposite approach', 'Identify 3 businesses that succeeded with this inversion', 'Model the unit economics', 'Run a 30-day experiment', 'Measure against current approach'],
          risks: ['Counter-intuitive to stakeholders', 'Short-term revenue impact'],
          requiredResources: ['Leadership buy-in', 'Experiment budget'],
          inspiration: `Inversion: opposite of ${currentApproach}`,
          technique: 'inversion',
          tags: ['inversion', 'opposite'],
        },
        businessId,
      ),
    ];
  }

  fallbackAnalogyIdea(businessId: string, company: string, principles: string[]): CreativeIdea[] {
    return [
      this.enrichIdea(
        {
          title: `${company}-Style ${principles[0] ?? 'Approach'}`,
          description: `Apply ${company}'s principle of "${principles[0] ?? 'excellence'}" to our business. What would change if we truly embodied this principle?`,
          category: 'strategy',
          novelty: 0.5,
          feasibility: 0.6,
          estimatedImpact: 0.5,
          implementationSteps: [`Research how ${company} implements this principle`, 'Identify 3 applications in our business', 'Prioritize by impact', 'Implement top priority', 'Measure results'],
          risks: ['May not fit our context', 'Requires cultural shift'],
          requiredResources: ['Research: 3 days', 'Implementation: varies'],
          inspiration: `Analogy: ${company} (${principles.join(', ')})`,
          technique: 'analogy',
          tags: ['analogy', company],
        },
        businessId,
      ),
    ];
  }

  fallbackConstraintRemovalIdeas(businessId: string, prompt: string, count: number): CreativeIdea[] {
    const ideas: CreativeIdea[] = [];
    const constraints = ['money', 'time', 'technology', 'talent'];

    for (let i = 0; i < Math.min(count, constraints.length); i++) {
      ideas.push(
        this.enrichIdea(
          {
            title: `Unlimited ${constraints[i]} Vision`,
            description: `If ${constraints[i]} were unlimited: ${prompt}. What would we build? Then scale back to a realistic MVP.`,
            category: 'strategy',
            novelty: 0.7,
            feasibility: 0.3,
            estimatedImpact: 0.7,
            implementationSteps: [`Dream: unlimited ${constraints[i]}`, 'Document the vision', 'Identify the core value', 'Build MVP with current resources', 'Validate and iterate'],
            risks: ['Reality check may demotivate', 'Scope creep risk'],
            requiredResources: ['Workshop: 2 hours', 'MVP: 2-4 weeks'],
            inspiration: `Unconstrained: unlimited ${constraints[i]}`,
            technique: 'constraint_removal',
            tags: ['unconstrained', 'blue-sky'],
          },
          businessId,
        ),
      );
    }
    return ideas;
  }

  fallbackExtremeUserIdea(businessId: string, userType: string, description: string): CreativeIdea {
    return this.enrichIdea(
      {
        title: `Extreme ${userType} Feature`,
        description: `Design a feature specifically for the extreme ${userType}: ${description}. What would make them absolutely love us?`,
        category: 'product',
        novelty: 0.6,
        feasibility: 0.45,
        estimatedImpact: 0.55,
        implementationSteps: [`Interview 3 ${userType} users`, 'Identify top pain point', 'Design extreme solution', 'Build MVP', 'Test with extreme users'],
        risks: ['May not appeal to average user', 'Narrow market'],
        requiredResources: ['User research: 1 week', 'Engineering: 2-3 weeks'],
        inspiration: `Designed for ${userType}: ${description}`,
        technique: 'extreme_users',
        tags: ['extreme-user', userType],
      },
      businessId,
    );
  }

  fallbackTrendIdea(businessId: string, trend: { name: string; description: string; timeframe: string }): CreativeIdea {
    return this.enrichIdea(
      {
        title: `Ride: ${trend.name}`,
        description: `Exploit the emerging trend of ${trend.name}: ${trend.description}. Timeframe: ${trend.timeframe}.`,
        category: 'strategy',
        novelty: 0.55,
        feasibility: 0.5,
        estimatedImpact: 0.6,
        implementationSteps: [`Research ${trend.name} in our industry`, 'Identify first-mover opportunity', 'Build quick prototype', 'Launch to early adopters', 'Iterate based on feedback'],
        risks: ['Trend may not materialize', 'Competition may move faster'],
        requiredResources: ['Research: 3 days', 'Prototype: 2-4 weeks'],
        inspiration: `Riding trend: ${trend.name} (${trend.timeframe})`,
        technique: 'trend_riding',
        tags: ['trend', trend.name],
      },
      businessId,
    );
  }

  fallbackProblemFirstIdeas(businessId: string, prompt: string, count: number): CreativeIdea[] {
    const ideas: CreativeIdea[] = [];
    const problems = [
      'customers spending too much time on manual tasks',
      'customers not getting value fast enough',
      'customers struggling to justify cost to stakeholders',
      'customers unable to integrate with their existing tools',
    ];

    for (let i = 0; i < Math.min(count, problems.length); i++) {
      ideas.push(
        this.enrichIdea(
          {
            title: `Solve: ${problems[i].slice(0, 40)}`,
            description: `Deep problem: ${problems[i]}. ${prompt}. How can we make this problem disappear entirely?`,
            category: 'product',
            novelty: 0.5,
            feasibility: 0.55,
            estimatedImpact: 0.65,
            implementationSteps: [`Interview 5 customers about ${problems[i]}`, 'Quantify the pain', 'Design solution', 'Prototype and test', 'Ship and measure relief'],
            risks: ['Problem may be symptoms of larger issue', 'Solution may create new problems'],
            requiredResources: ['Customer interviews: 3 days', 'Engineering: 2-4 weeks'],
            inspiration: `Solving: ${problems[i]}`,
            technique: 'problem_first',
            tags: ['problem-first', 'customer-pain'],
          },
          businessId,
        ),
      );
    }
    return ideas;
  }

  fallbackStrategyGeneration(
    businessId: string,
    goal: string,
    businessContext: Record<string, unknown>,
  ): Promise<CreativeIdea[]> {
    const ideas = [
      this.enrichIdea(
        {
          title: `AI-Powered ${goal.slice(0, 30)}`,
          description: `Leverage AI to accelerate ${goal}. Use automation and personalization to achieve goals faster and at scale. Context: ${businessContext?.name ?? 'business'} in ${businessContext?.industry ?? 'industry'}.`,
          category: 'automation',
          novelty: 0.6,
          feasibility: 0.5,
          estimatedImpact: 0.7,
          implementationSteps: ['Audit current manual processes', 'Identify AI automation opportunities', 'Implement top 3 automations', 'Measure time savings', 'Scale successful automations'],
          risks: ['AI quality may not meet standards', 'Requires training data'],
          requiredResources: ['AI platform access', 'Engineering: 3-4 weeks'],
          inspiration: 'AI automation trend + business context',
          technique: 'combination',
          tags: ['AI', 'automation', 'strategy'],
        },
        businessId,
      ),
      this.enrichIdea(
        {
          title: 'Community-Led Growth Loop',
          description: `Build a community of power users who help each other achieve ${goal}. Community members become advocates, reducing CAC and increasing retention.`,
          category: 'marketing',
          novelty: 0.65,
          feasibility: 0.55,
          estimatedImpact: 0.75,
          implementationSteps: ['Identify 10 power users', 'Create community platform', 'Seed with valuable content', 'Enable peer-to-peer support', 'Reward top contributors'],
          risks: ['Community may not engage', 'Requires ongoing moderation'],
          requiredResources: ['Community platform', 'Community manager: 0.5 FTE'],
          inspiration: 'Trend riding: community-led growth',
          technique: 'trend_riding',
          tags: ['community', 'growth', 'marketing'],
        },
        businessId,
      ),
      this.enrichIdea(
        {
          title: 'Reverse the Funnel',
          description: `Instead of chasing leads for ${goal}, make leads chase you. Create irresistible content/tools that attract inbound interest.`,
          category: 'marketing',
          novelty: 0.7,
          feasibility: 0.4,
          estimatedImpact: 0.8,
          implementationSteps: ['Identify biggest customer pain point', 'Create free tool solving it', 'Gate with email capture', 'Nurture captured leads', 'Convert to paid'],
          risks: ['Free tool may cannibalize paid product', 'Long payback period'],
          requiredResources: ['Engineering: 4-6 weeks', 'Content: 2 weeks'],
          inspiration: 'Inversion: make customers come to you',
          technique: 'inversion',
          tags: ['inbound', 'content', 'growth'],
        },
        businessId,
      ),
      this.enrichIdea(
        {
          title: 'Strategic Partnership Channel',
          description: `Partner with complementary businesses to co-sell or integrate. Leverage their customer base to accelerate ${goal}.`,
          category: 'partnership',
          novelty: 0.5,
          feasibility: 0.6,
          estimatedImpact: 0.7,
          implementationSteps: ['Map complementary businesses', 'Rank by customer overlap', 'Reach out to top 10', 'Negotiate pilot partnership', 'Scale successful partnerships'],
          risks: ['Partner dependency', 'Revenue sharing complexity'],
          requiredResources: ['BD lead: 0.5 FTE', 'Integration: 2-4 weeks'],
          inspiration: 'Analogy: Airbnb partnership model',
          technique: 'analogy',
          tags: ['partnership', 'growth', 'channel'],
        },
        businessId,
      ),
      this.enrichIdea(
        {
          title: 'Outcome-Based Pricing Pivot',
          description: `Switch from seat-based to outcome-based pricing. Charge only when customers achieve ${goal}. Aligns incentives and reduces buyer risk.`,
          category: 'pricing',
          novelty: 0.8,
          feasibility: 0.3,
          estimatedImpact: 0.85,
          implementationSteps: ['Define measurable outcome metric', 'Model unit economics', 'Build outcome tracking', 'Pilot with 3 customers', 'Iterate pricing model'],
          risks: ['Revenue unpredictability', 'Outcome attribution complexity'],
          requiredResources: ['Finance modeling: 1 week', 'Engineering: 3-4 weeks'],
          inspiration: 'Trend riding: outcome-based pricing',
          technique: 'trend_riding',
          tags: ['pricing', 'innovation', 'model'],
        },
        businessId,
      ),
    ];

    return Promise.resolve(ideas);
  }

  fallbackLateralSolutions(problem: string, reframe: string, businessId: string, sessionId: string): CreativeIdea[] {
    const reframeDescriptions: Record<string, string> = {
      scale_up: 'At massive scale, this becomes a distribution/infrastructure problem.',
      resource_flip: 'With the constraint flipped, the bottleneck moves elsewhere.',
      benefit_flip: 'This problem signals unmet demand we can capture.',
    };

    return [
      this.enrichIdea(
        {
          title: `${reframe} Solution for ${problem.slice(0, 30)}`,
          description: `${reframeDescriptions[reframe] ?? 'Reframed solution'} Apply lateral thinking to transform this problem into an opportunity.`,
          category: 'strategy',
          novelty: 0.6,
          feasibility: 0.45,
          estimatedImpact: 0.6,
          implementationSteps: ['Validate reframe assumption', 'Design solution for reframed problem', 'Test with users', 'Iterate'],
          risks: ['Reframe may not hold', 'Solution may miss original problem'],
          requiredResources: ['Research: 2-3 days'],
          inspiration: `Lateral thinking: ${reframe} reframe`,
          technique: 'problem_first',
          tags: ['lateral-thinking', reframe],
        },
        businessId,
        sessionId,
      ),
    ];
  }
}
