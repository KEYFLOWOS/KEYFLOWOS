/**
 * ============================================================================
 * KEY Cortex — Layer 6: CREATIVE IDEATION ENGINE
 * ============================================================================
 *
 * KEY generates genuinely novel business strategies — not generic advice,
 * but creative, tailored ideas that emerge from the intersection of business
 * context, genome insights, and structured creativity techniques.
 *
 * Seven Creativity Techniques:
 *   1. COMBINATION       — What if we combined X + Y? (Uber = taxis + phones)
 *   2. INVERSION         — What if we did the OPPOSITE? (Netflix = no fees)
 *   3. ANALOGY           — What would Amazon/Apple/Tesla do?
 *   4. CONSTRAINT REMOVAL — What if money/time were unlimited?
 *   5. EXTREME USERS     — What would power user vs first-timer want?
 *   6. TREND RIDING      — What emerging trends can we exploit?
 *   7. PROBLEM FIRST     — What's the biggest unsolved customer problem?
 *
 * Philosophy: Creativity is not randomness — it is structured exploration
 * of a vast possibility space. KEY uses business-specific context to
 * constrain the search space to ideas that are actually relevant, then
 * applies creativity techniques to navigate that space efficiently.
 * ============================================================================
 */

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AiUsageService } from '../ai/ai-usage.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import {
  filterOutSecretRows,
  projectKeyCortexMemoryRowsForReader,
  type MemoryReaderContext,
} from './memory-class-read-projection';
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { KeyCortexInsightService } from './key-cortex-insight.service';
// node:crypto, not the `uuid` package: uuid@14 is ESM-only, this server
// compiles to CommonJS, and Node <20.19 cannot require() ESM — so importing
// it crashed `node dist/main.js` with ERR_REQUIRE_ESM before NestFactory ran.
// randomUUID returns a v4 UUID string, and every call site here is a bare
// uuidv4() with no arguments, so this is a true drop-in.
import { randomUUID as uuidv4 } from 'node:crypto';
import { keyCronsDisabled } from '../../core/config/env';
import { RedisService } from '../../core/redis/redis.service';
import { claimOccurrence, utcDateSlot } from '../../core/scheduling/occurrence-claim';
import { dnaScoresForReader, isFinanceRecommendation, isMoneyLabel, proposalTextStatesMoney } from '../business-genome/key-genome/genome-finance-scope';

import { CreativityFallbacksDelegate } from './creativity/creativity-fallbacks';
import { CreativityTechniquesDelegate } from './creativity/creativity-techniques.delegate';
import type {
  BrainstormResult,
  CreativeCategory,
  CreativeIdea,
  CreativityTechnique,
  IdeaStatus,
  LateralRefame,
} from './creativity/creativity.types';

export type {
  BrainstormResult,
  CreativeCategory,
  CreativeIdea,
  CreativityTechnique,
  IdeaStatus,
  LateralRefame,
  TrendOpportunity,
} from './creativity/creativity.types';


const MEMORY_TYPE_CREATIVE_IDEA = 'creative_idea';

@Injectable()
export class KeyCortexCreativityService {
  private readonly logger = new Logger(KeyCortexCreativityService.name);

  /** In-memory creative history cache — also persisted to DB */
  private creativeHistory: Map<string, CreativeIdea[]> = new Map();

  /** Analogy reference companies for structured ideation */
  private readonly analogyCompanies = [
    { name: 'Amazon', principles: ['customer obsession', 'long-term thinking', 'operational excellence', 'willingness to invent'] },
    { name: 'Apple', principles: ['design-first', 'premium positioning', 'ecosystem lock-in', 'minimalism'] },
    { name: 'Tesla', principles: ['vertical integration', 'first-principles thinking', 'direct-to-consumer', 'software-first'] },
    { name: 'Netflix', principles: ['data-driven decisions', 'personalization', 'subscription model', 'content as product'] },
    { name: 'Airbnb', principles: ['two-sided marketplace', 'trust through reviews', 'asset-light', 'community-driven'] },
    { name: 'Stripe', principles: ['developer-first', 'API elegance', 'global by default', 'infrastructure play'] },
    { name: 'Nike', principles: ['brand over product', 'emotional marketing', 'athlete partnerships', 'direct-to-consumer'] },
    { name: 'Costco', principles: ['membership model', 'bulk efficiency', 'limited selection', 'employee-first'] },
  ];

  /** Emerging trends for trend-riding technique */
  private readonly emergingTrends = [
    { name: 'AI-powered personalization', description: 'Using AI to create hyper-personalized experiences at scale', timeframe: 'now' },
    { name: 'Subscription fatigue counter-trend', description: 'Pay-per-use and micro-subscription models emerging', timeframe: '1-2 years' },
    { name: 'Community-led growth', description: 'Building growth through user communities rather than ads', timeframe: 'now' },
    { name: 'No-code / Low-code automation', description: 'Empowering non-technical users to build workflows', timeframe: 'now' },
    { name: 'Sustainability as competitive advantage', description: 'Green practices becoming market differentiators', timeframe: '1-3 years' },
    { name: 'Remote-first operations', description: 'Building for distributed teams as default', timeframe: 'now' },
    { name: 'Privacy-first data strategies', description: 'Zero-party data and first-party relationships', timeframe: 'now' },
    { name: 'Generative AI integration', description: 'Embedding AI generation into core product workflows', timeframe: 'now' },
    { name: 'Micro-SaaS ecosystems', description: 'Small, focused tools that integrate into platforms', timeframe: '1-2 years' },
    { name: 'Outcome-based pricing', description: 'Charging based on results rather than seats/usage', timeframe: '2-3 years' },
  ];

  private readonly fallbacksDelegate: CreativityFallbacksDelegate;
  private readonly techniquesDelegate: CreativityTechniquesDelegate;

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiUsage: AiUsageService,
    private readonly contextService: KeyCortexContextV2Service,
    private readonly insightService: KeyCortexInsightService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {
    this.fallbacksDelegate = new CreativityFallbacksDelegate(
      (partial, businessId, sessionId) =>
        this.enrichIdea(partial, businessId, sessionId),
    );
    this.techniquesDelegate = new CreativityTechniquesDelegate(
      this.aiUsage,
      this.logger,
      this.analogyCompanies,
      (partial, businessId, sessionId) =>
        this.enrichIdea(partial, businessId, sessionId),
      (context) => this.extractBusinessElements(context),
      (industry, count) => this.selectRelevantTrends(industry, count),
      this.fallbacksDelegate,
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     PUBLIC API — Brainstorming
     ═══════════════════════════════════════════════════════════════ */

  /**
   * brainstorm — The primary creative ideation pipeline.
   *
   * Uses AI + 7 creativity techniques to generate diverse, novel ideas.
   * Each idea is scored on: novelty × feasibility × impact.
   *
   * Results are separated into:
   *   • favorites — best overall score (high novelty + feasible + impactful)
   *   • wildcards — high novelty, low feasibility (moonshots)
   *   • all ideas — complete ranked list
   */
  async brainstorm(
    prompt: string,
    businessId: string,
    options?: {
      category?: string;
      count?: number;
      wildcards?: boolean;
      techniques?: CreativityTechnique[];
    },
  ): Promise<BrainstormResult> {
    const sessionId = uuidv4();
    const startedAt = Date.now();
    const requestedCount = options?.count ?? 10;
    const enableWildcards = options?.wildcards ?? true;
    const techniquesToUse = options?.techniques ?? this.techniquesDelegate.allTechniques();

    this.logger.log(`[Creativity:${sessionId}] 🎨 Brainstorming "${prompt.slice(0, 60)}..." for ${businessId}`);

    // 1. Get full business context
    const businessContext = await this.contextService.getFullContext(businessId);
    const genomeInsights = await this.getGenomeInsights(businessId);

    // 2. Run each creativity technique
    const allIdeas: CreativeIdea[] = [];
    const themes: string[] = [];

    for (const technique of techniquesToUse) {
      try {
        const techniqueIdeas = await this.techniquesDelegate.runTechnique(technique, prompt, businessId, businessContext as unknown as Record<string, unknown>, genomeInsights, requestedCount);
        allIdeas.push(...techniqueIdeas);
        this.logger.debug(`[Creativity:${sessionId}] Technique "${technique}" generated ${techniqueIdeas.length} ideas`);
      } catch (error) {
        this.logger.warn(`[Creativity:${sessionId}] Technique "${technique}" failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // 3. Score all ideas
    const scoredIdeas = this.scoreIdeas(allIdeas);

    // 4. Extract themes
    const extractedThemes = await this.extractThemes(scoredIdeas);
    themes.push(...extractedThemes);

    // 5. Separate into favorites and wildcards
    const favorites = scoredIdeas
      .filter((i) => i.score > 0.5 && i.feasibility > 0.4)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.ceil(requestedCount / 2));

    const wildcards = enableWildcards
      ? scoredIdeas
          .filter((i) => i.novelty > 0.7 && i.feasibility < 0.4)
          .sort((a, b) => b.novelty - a.novelty)
          .slice(0, Math.ceil(requestedCount / 3))
      : [];

    // 6. Filter by category if requested
    let filteredIdeas = scoredIdeas;
    if (options?.category) {
      filteredIdeas = scoredIdeas.filter((i) => i.category === (options.category as CreativeCategory));
    }

    const result: BrainstormResult = {
      prompt,
      ideas: filteredIdeas.sort((a, b) => b.score - a.score),
      themes,
      wildcards,
      favorites,
      techniquesUsed: techniquesToUse,
      totalIdeasGenerated: allIdeas.length,
      sessionId,
      generatedAt: new Date(),
    };

    // 7. Persist all ideas to history
    await this.persistIdeas(businessId, scoredIdeas);

    this.logger.log(
      `[Creativity:${sessionId}] ✅ Brainstorm complete in ${Date.now() - startedAt}ms — ` +
        `${allIdeas.length} ideas, ${favorites.length} favorites, ${wildcards.length} wildcards`,
    );

    return result;
  }

  /**
   * generateNovelStrategy — Generate business-specific strategies.
   *
   * Unlike generic brainstorming, this method gets deep context about
   * the business and generates strategies that are SPECIFIC to this
   * business's situation, DNA, and goals. Not generic advice.
   *
   * Returns the top 5 ideas with detailed implementation steps.
   */
  async generateNovelStrategy(businessId: string, goal: string): Promise<CreativeIdea[]> {
    const sessionId = uuidv4();
    this.logger.log(`[Creativity:${sessionId}] 🎯 Generating novel strategy for ${businessId}: ${goal}`);

    // 1. Get full business context
    const businessContext = await this.contextService.getFullContext(businessId);
    const genomeInsights = await this.getGenomeInsights(businessId);
    const recentInsights = ([] as Array<{ description: string; type: string }>) /* KeyCortexInsightService has no getRecentInsights; enrichment omitted */;

    // 2. Build a rich prompt from all available context
    const contextSummary = this.buildContextSummary(businessContext as unknown as Record<string, unknown>, genomeInsights, recentInsights);

    const prompt = `You are KEY's creative strategy engine. Generate 5 SPECIFIC, NOVEL business strategies for this company.

GOAL: ${goal}

BUSINESS CONTEXT:
${contextSummary}

REQUIREMENTS:
- Each strategy must be SPECIFIC to this business — no generic advice
- Each must use a different creativity technique
- Include concrete implementation steps (3-5 steps each)
- Assess novelty (0-1), feasibility (0-1), and impact (0-1)
- Identify risks and required resources

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0,
  "feasibility": 0.0,
  "estimatedImpact": 0.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "which technique inspired this",
  "technique": "combination|inversion|analogy|constraint_removal|extreme_users|trend_riding|problem_first",
  "tags": ["..."]
}]`;

    // 3. Call AI
    const response = await this.aiUsage.trackAndComplete(
      businessId,
      undefined,
      'creativity-strategy',
      {
        messages: [{ role: 'user' as const, content: prompt }],
      temperature: 0.85, maxTokens: 4000
      },
    );

    // 4. Parse and enrich
    let ideas: CreativeIdea[];
    try {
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
        technique: string;
        tags: string[];
      }>;

      ideas = parsed.map((p) =>
          this.enrichIdea(
            { ...p, technique: p.technique as CreativityTechnique },
            businessId,
            sessionId,
          ),
        );
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Fallback: generate ideas using techniques
      ideas = await this.fallbacksDelegate.fallbackStrategyGeneration(businessId, goal, businessContext as unknown as Record<string, unknown>);
    }

    // 5. Score and rank
    const scored = this.scoreIdeas(ideas).sort((a, b) => b.score - a.score);

    // 6. Persist
    await this.persistIdeas(businessId, scored);

    this.logger.log(`[Creativity:${sessionId}] 🎯 Generated ${scored.length} novel strategies`);

    return scored.slice(0, 5);
  }

  /**
   * lateralThinking — Reframe a problem 3 different ways.
   *
   * KEY applies Edward de Bono's lateral thinking principles:
   * the same problem viewed from 3 different angles produces
   * qualitatively different (and often better) solutions.
   */
  async lateralThinking(problem: string, businessId: string): Promise<LateralRefame[]> {
    const sessionId = uuidv4();
    this.logger.log(`[Creativity:${sessionId}] 🤔 Lateral thinking on: ${problem.slice(0, 60)}...`);

    // Get business context
    const businessContext = await this.contextService.getFullContext(businessId);

    // 3 reframes
    const reframes: LateralRefame[] = [
      {
        originalProblem: problem,
        reframe: 'scale-up',
        reframeDescription: 'What if this problem were 100× bigger? What if it affected 1 million people?',
        solutions: [],
      },
      {
        originalProblem: problem,
        reframe: 'resource-flip',
        reframeDescription: 'What if you had unlimited money but zero time? Or unlimited time but zero money?',
        solutions: [],
      },
      {
        originalProblem: problem,
        reframe: 'benefit-flip',
        reframeDescription: "What if this 'problem' is actually an opportunity in disguise? What would make this desirable?",
        solutions: [],
      },
    ];

    // Generate solutions for each reframe
    for (const reframe of reframes) {
      try {
        const prompt = `Problem: ${problem}
Reframe: ${reframe.reframeDescription}
Business context: ${JSON.stringify(businessContext).slice(0, 500)}

Generate 2 creative solutions for this reframed problem.
Each solution must be specific, actionable, and novel.

Return JSON:
[{
  "title": "...",
  "description": "...",
  "category": "product|marketing|operations|pricing|partnership|automation|strategy",
  "novelty": 0.0,
  "feasibility": 0.0,
  "estimatedImpact": 0.0,
  "implementationSteps": ["..."],
  "risks": ["..."],
  "requiredResources": ["..."],
  "inspiration": "lateral-thinking-${reframe.reframe}"
}]`;

        const response = await this.aiUsage.trackAndComplete(
          businessId,
          undefined,
          'creativity-lateral',
          {
            messages: [{ role: 'user' as const, content: prompt }],
          temperature: 0.9, maxTokens: 2000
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

        reframe.solutions = parsed.map((p) =>
          this.enrichIdea(
            { ...p, technique: 'problem_first', tags: ['lateral-thinking', reframe.reframe] },
            businessId,
            sessionId,
          ),
        );
      } catch (error) {
        this.logger.warn(`Lateral reframe "${reframe.reframe}" failed: ${error instanceof Error ? error.message : String(error)}`);
        reframe.solutions = this.fallbacksDelegate.fallbackLateralSolutions(problem, reframe.reframe, businessId, sessionId);
      }
    }

    // Persist
    for (const reframe of reframes) {
      await this.persistIdeas(businessId, reframe.solutions);
    }

    this.logger.log(`[Creativity:${sessionId}] 🤔 Lateral thinking complete — ${reframes.reduce((s, r) => s + r.solutions.length, 0)} solutions across 3 reframes`);

    return reframes;
  }

  /**
   * getCreativeHistory — Return all previously generated ideas.
   *
   * Includes status tracking: implemented / pending / rejected.
   * Enables KEY to learn from its own creative output.
   */
  async getCreativeHistory(businessId: string): Promise<CreativeIdea[]> {
    // Check in-memory cache
    const cached = this.creativeHistory.get(businessId) ?? [];

    // Query database
    const dbIdeas: Array<Record<string, unknown>> = []; // model absent from schema.prisma; call short-circuited to undefined and never ran

    const allIdeas = [
      ...cached,
      ...((dbIdeas ?? []) as Array<Record<string, unknown>>).map((d) => this.deserializeIdea(d)),
    ];

    // Deduplicate by ID
    const seen = new Set<string>();
    const unique: CreativeIdea[] = [];
    for (const idea of allIdeas) {
      if (!seen.has(idea.id)) {
        seen.add(idea.id);
        unique.push(idea);
      }
    }

    return unique.sort((a, b) => b.generatedAt.getTime() - a.generatedAt.getTime());
  }

  /**
   * Update the status of a creative idea (implemented / rejected / etc.)
   */
  async updateIdeaStatus(businessId: string, ideaId: string, status: IdeaStatus, feedback?: string): Promise<CreativeIdea | null> {
    // Update in-memory cache
    const cached = this.creativeHistory.get(businessId) ?? [];
    const idea = cached.find((i) => i.id === ideaId);
    if (idea) {
      idea.status = status;
      idea.feedback = feedback;
      if (status === 'implemented') idea.implementedAt = new Date();
    }

    // Update database
    try {
      // model absent from schema.prisma; call short-circuited to undefined and never ran
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Table may not exist
    }

    return idea ?? null;
  }

  /* ═══════════════════════════════════════════════════════════════
     SCHEDULED — Periodic Creative Exploration
     ═══════════════════════════════════════════════════════════════ */

  /** Daily creative exploration — 5:00 AM */
  @Cron('0 5 * * *')
  async scheduledCreativeExploration(): Promise<void> {
    // V1-24: KEY_DISABLED (or DISABLE_SCHEDULERS) stops this job before it reads anything.
    if (keyCronsDisabled()) return;
    if (!(await claimOccurrence(this.redis, 'key-creativity-exploration', utcDateSlot(), 23 * 60 * 60 * 1000))) return;
    this.logger.log('[Creativity] 🌅 Starting daily creative exploration');

    const businesses = await this.findAllActiveBusinesses();
    for (const businessId of businesses) {
      try {
        // This job used to be inert by construction: `recentInsights` was a
        // hardcoded [] followed by `if (length === 0) continue`, so it skipped
        // every business every day. The enrichment source it wanted had been
        // removed and never replaced.
        //
        // It now sparks from what the intuition layer actually found overnight.
        // Weak signals are the right input for creative exploration: they are
        // the things nobody has explained yet.
        await runForTenant(businessId, async () => {
          const signals = await this.recentWeakSignals(businessId);
          if (signals.length === 0) return;

          const top = signals[0];
          const prompt = `KEY's intuition layer detected this weak signal in the business: "${top.description}"

It has not yet been explained. Generate creative, concrete opportunities or
explanations this signal suggests. Ground every idea in the business's own data.`;

          // brainstorm() already calls persistIdeas internally, so the result is
          // durable as soon as it returns. Logged here so the daily job's effect
          // is observable rather than inferred.
          const result = await this.brainstorm(prompt, businessId, { count: 3, wildcards: false });
          this.logger.log(
            `[Creativity] ${result.ideas.length} ideas from weak signal "${top.description.slice(0, 60)}"`,
          );
        });
      } catch (err) {
        this.logger.error(`Creative exploration failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /**
   * The highest-scoring weak signals the intuition layer recorded recently.
   *
   * Read from KeyCortexMemory rather than calling the intuition service, so the
   * two organs stay decoupled — creativity consumes what was durably observed,
   * not a fresh scan it would pay for again.
   */
  private async recentWeakSignals(
    businessId: string,
    readerContext?: MemoryReaderContext,
  ): Promise<Array<{ description: string; confidence: number }>> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    try {
      const rows = await this.prisma.client.keyCortexMemory.findMany({
        where: { businessId, type: 'weak_signal', createdAt: { gte: since } },
        orderBy: { confidence: 'desc' },
        take: 5,
        select: { id: true, key: true, userId: true, value: true, confidence: true },
      });
      const visible = readerContext
        ? projectKeyCortexMemoryRowsForReader(
            rows.map((r) => ({ ...r, type: 'weak_signal' })),
            readerContext,
            {
              businessId,
              path: 'KeyCortexCreativityService.recentWeakSignals',
              logger: this.logger,
            },
          )
        : filterOutSecretRows(rows, (r) => ({ dataClass: null, texts: [r.value] }));

      const out: Array<{ description: string; confidence: number }> = [];
      for (const row of visible) {
        try {
          const parsed = JSON.parse(row.value) as { description?: string };
          if (parsed.description) {
            out.push({ description: parsed.description, confidence: row.confidence });
          }
        } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          // one malformed row must not lose the rest
        }
      }
      return out;
    } catch (error: unknown) {
      this.logger.warn(
        `[Creativity] Could not read weak signals: ` +
          `${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }


  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — SCORING & ENRICHMENT
     ═══════════════════════════════════════════════════════════════ */

  private scoreIdeas(ideas: CreativeIdea[]): CreativeIdea[] {
    return ideas.map((idea) => {
      // Composite score: novelty × feasibility × impact
      // With feasibility penalty for wildcards
      const rawScore = idea.novelty * idea.feasibility * idea.estimatedImpact;

      // Boost for balanced ideas (high on all three dimensions)
      const balanceBonus = 1 + (1 - Math.abs(idea.novelty - idea.feasibility)) * 0.1;

      // Feasibility floor: ideas below 0.1 feasibility are essentially impossible
      const feasibilityMultiplier = idea.feasibility < 0.1 ? 0.1 : 1;

      const score = rawScore * balanceBonus * feasibilityMultiplier;

      return { ...idea, score: Math.round(score * 1000) / 1000 };
    });
  }

  private enrichIdea(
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
  ): CreativeIdea {
    return {
      id: uuidv4(),
      title: partial.title,
      description: partial.description,
      category: (partial.category as CreativeCategory) ?? 'strategy',
      novelty: Math.max(0, Math.min(1, partial.novelty ?? 0.5)),
      feasibility: Math.max(0, Math.min(1, partial.feasibility ?? 0.5)),
      estimatedImpact: Math.max(0, Math.min(1, partial.estimatedImpact ?? 0.5)),
      implementationSteps: partial.implementationSteps ?? [],
      risks: partial.risks ?? [],
      requiredResources: partial.requiredResources ?? [],
      inspiration: partial.inspiration ?? `Generated via ${partial.technique}`,
      technique: partial.technique,
      businessId,
      status: 'generated',
      score: 0, // Will be computed by scoreIdeas
      generatedAt: new Date(),
      tags: partial.tags ?? [partial.technique],
    };
  }

  private async extractThemes(ideas: CreativeIdea[]): Promise<string[]> {
    if (ideas.length === 0) return [];

    const combinedText = ideas.map((i) => `${i.title} ${i.description}`).join(' ');
    const words = combinedText
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 5);

    const frequency = new Map<string, number>();
    for (const word of words) {
      frequency.set(word, (frequency.get(word) ?? 0) + 1);
    }

    // Return top recurring themes
    return [...frequency.entries()]
      .filter(([, count]) => count > 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word]) => word);
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — CONTEXT & GENOME
     ═══════════════════════════════════════════════════════════════ */

  // FU-KEY-GENOME-READS-RESIDUAL (D-235): the genome the creative techniques are prompted with has no reader (a daily
  // cron), and its ideas are served to every member (GET cortex/awareness), so it is projected as for a reader without
  // revenue read: the non-money DNA dimensions and the non-finance recommendations only; stage, readiness and the
  // other composite fields are withheld (D-233).
  private async getGenomeInsights(businessId: string): Promise<string[]> {
    try {
      const genome = (await this.contextService.getGenomeContext(businessId)) as unknown as Record<string, unknown>;
      const recs = Array.isArray(genome?.recommendations) ? (genome.recommendations as Array<Record<string, unknown>>) : [];
      const visible: Record<string, unknown> = {
        dnaScores: dnaScoresForReader((genome?.dnaScores ?? {}) as Record<string, unknown>, false),
        // Recommendations arrive as strings in production (context-v2 getGenomeContext) or as rows; a string is judged by
        // its text, a row by its domain and text (round 2, correctness minor 3).
        recommendations: recs
          .filter((r: unknown) =>
            typeof r === 'string'
              ? !proposalTextStatesMoney(r) && !isMoneyLabel(r)
              : !isFinanceRecommendation({ domain: ((r as Record<string, unknown>).domain ?? (r as Record<string, unknown>).category ?? null) as string | null, title: ((r as Record<string, unknown>).title ?? null) as string | null }) &&
                !proposalTextStatesMoney(JSON.stringify(r)),
          ),
      };
      return Object.entries(visible).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 200)}`);
    } catch (err) { this.logger.warn(`[key-cortex-creativity.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private buildContextSummary(businessContext: Record<string, unknown>, genomeInsights: string[], recentInsights: Array<{ description: string; type: string }>): string {
    const parts: string[] = [];

    if (businessContext?.name) parts.push(`Business: ${businessContext.name}`);
    if (businessContext?.industry) parts.push(`Industry: ${businessContext.industry}`);
    if (businessContext?.size) parts.push(`Size: ${businessContext.size}`);
    if (businessContext?.stage) parts.push(`Stage: ${businessContext.stage}`);
    if (businessContext?.revenueModel) parts.push(`Revenue model: ${businessContext.revenueModel}`);
    if (businessContext?.primaryProduct) parts.push(`Primary product: ${businessContext.primaryProduct}`);
    if (businessContext?.targetMarket) parts.push(`Target market: ${businessContext.targetMarket}`);
    if (businessContext?.competitivePosition) parts.push(`Competitive position: ${businessContext.competitivePosition}`);

    if (genomeInsights.length > 0) {
      parts.push(`\nGenome Insights:\n${genomeInsights.slice(0, 5).join('\n')}`);
    }

    if (recentInsights.length > 0) {
      parts.push(`\nRecent Insights:\n${recentInsights.slice(0, 3).map((i) => `- [${i.type}] ${i.description}`).join('\n')}`);
    }

    return parts.join('\n') || 'No detailed business context available.';
  }

  private extractBusinessElements(context: Record<string, unknown>): string[] {
    const elements: string[] = [];

    if (context?.products) elements.push(...(context.products as string[]));
    if (context?.services) elements.push(...(context.services as string[]));
    if (context?.features) elements.push(...(context.features as string[]));
    if (context?.channels) elements.push(...(context.channels as string[]));
    if (context?.customerSegments) elements.push(...(context.customerSegments as string[]));
    if (context?.revenueStreams) elements.push(...(context.revenueStreams as string[]));
    if (context?.partnerships) elements.push(...(context.partnerships as string[]));

    // Add default elements if none found
    if (elements.length === 0) {
      elements.push('product', 'service', 'customers', 'pricing', 'marketing', 'support', 'operations', 'partnerships');
    }

    return [...new Set(elements)];
  }

  private selectRelevantTrends(industry: string, count: number): Array<{ name: string; description: string; timeframe: string }> {
    // Score each trend by relevance to industry
    const scored = this.emergingTrends.map((trend) => {
      let relevance = 0.5;

      // Industry-specific relevance boosts
      const industryKeywords: Record<string, string[]> = {
        saas: ['AI-powered personalization', 'subscription', 'no-code', 'generative AI', 'micro-SaaS'],
        ecommerce: ['AI-powered personalization', 'sustainability', 'community-led', 'subscription'],
        fintech: ['AI-powered personalization', 'privacy-first', 'outcome-based pricing', 'generative AI'],
        healthcare: ['AI-powered personalization', 'privacy-first', 'generative AI', 'community-led'],
        education: ['no-code', 'AI-powered personalization', 'community-led', 'generative AI'],
        marketing: ['AI-powered personalization', 'community-led', 'privacy-first', 'generative AI'],
      };

      const keywords = industryKeywords[industry.toLowerCase()] ?? [];
      if (keywords.some((k) => trend.name.toLowerCase().includes(k.toLowerCase()))) {
        relevance = 0.9;
      }

      return { ...trend, relevance };
    });

    // Sort by relevance and take top N
    return scored.sort((a, b) => b.relevance - a.relevance).slice(0, count);
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — PERSISTENCE & HELPERS
     ═══════════════════════════════════════════════════════════════ */

  /**
   * Persist generated ideas so they survive the process that thought of them.
   * Stored in KeyCortexMemory, which already has the shape needed (type
   * discriminator, free-form value, confidence), so no schema migration is
   * required. Called from brainstorm, generateNovelStrategy and
   * lateralThinking, so filling it in makes all three durable.
   */
  private async persistIdeas(businessId: string, ideas: CreativeIdea[]): Promise<void> {
    // Update in-memory cache first — it is the read path for the current
    // process and must stay populated even if the write below fails.
    const existing = this.creativeHistory.get(businessId) ?? [];
    this.creativeHistory.set(businessId, [...existing, ...ideas]);

    for (const idea of ideas) {
      try {
        await this.prisma.client.keyCortexMemory.create({
          data: {
            businessId,
            type: MEMORY_TYPE_CREATIVE_IDEA,
            key: idea.id,
            value: JSON.stringify({
              title: idea.title,
              description: idea.description,
              category: idea.category,
              novelty: idea.novelty,
              feasibility: idea.feasibility,
              estimatedImpact: idea.estimatedImpact,
              implementationSteps: idea.implementationSteps,
              risks: idea.risks,
              requiredResources: idea.requiredResources,
              inspiration: idea.inspiration,
              technique: idea.technique,
            }),
            source: 'creativity',
            // Feasibility, not novelty: a wildly novel idea nobody can execute
            // should not outrank a practical one when these are read back.
            confidence: idea.feasibility,
          },
        });
      } catch (error: unknown) {
        // Idea generation must not fail because storage did.
        this.logger.warn(
          `[Creativity] Could not persist idea ${idea.id}: ` +
            `${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }
  }

  private deserializeIdea(dbRecord: Record<string, unknown>): CreativeIdea {
    return {
      id: (dbRecord.id as string) ?? uuidv4(),
      title: (dbRecord.title as string) ?? '',
      description: (dbRecord.description as string) ?? '',
      category: (dbRecord.category as CreativeCategory) ?? 'strategy',
      novelty: Number(dbRecord.novelty ?? 0.5),
      feasibility: Number(dbRecord.feasibility ?? 0.5),
      estimatedImpact: Number(dbRecord.estimatedImpact ?? 0.5),
      implementationSteps: (dbRecord.implementationSteps as string[]) ?? [],
      risks: (dbRecord.risks as string[]) ?? [],
      requiredResources: (dbRecord.requiredResources as string[]) ?? [],
      inspiration: (dbRecord.inspiration as string) ?? '',
      technique: (dbRecord.technique as CreativityTechnique) ?? 'problem_first',
      businessId: (dbRecord.businessId as string) ?? '',
      status: (dbRecord.status as IdeaStatus) ?? 'generated',
      score: Number(dbRecord.score ?? 0),
      generatedAt: new Date((dbRecord.generatedAt as string) ?? Date.now()),
      implementedAt: dbRecord.implementedAt ? new Date(dbRecord.implementedAt as string) : undefined,
      feedback: (dbRecord.feedback as string) ?? undefined,
      tags: (dbRecord.tags as string[]) ?? [],
    };
  }

  private async findAllActiveBusinesses(): Promise<string[]> {
    const businesses = await this.prisma.client.business
      .findMany({ where: { deletedAt: null }, select: { id: true } })
      .catch(() => []);

    return (businesses as Array<{ id: string }>).map((b) => b.id);
  }
}
