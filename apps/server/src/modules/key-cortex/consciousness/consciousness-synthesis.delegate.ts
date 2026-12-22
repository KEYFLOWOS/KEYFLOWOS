import { Logger } from '@nestjs/common';
import {
  MindState,
  ConsciousResponse,
  EmotionalState,
  KeyEmotionalResponse,
  ReasoningMode,
  MultiModalReasoningResult,
  WeakSignal,
  ConfidenceReport,
  EthicalEvaluation,
  TemporalAnalysis,
} from '../key-cortex-consciousness.types';
import { CortexSession } from '../key-cortex.types';
import type { BodyState } from '../key-cortex-interoception.service';
import type { EndocrineSignal } from '../key-cortex-endocrine.service';
import { EVENT_MODULES } from '../key-cortex-prompt-context.service';

const WHOLE_CONTEXT_MODULES = EVENT_MODULES;

/**
 * Pure response synthesis, endocrine signal derivation, mind-state selection,
 * fallback/withheld response builders, and formatting helpers for Layer 9.
 */
export class ConsciousnessSynthesisDelegate {
  constructor(
    private readonly logger: Logger,
    private readonly withheldText: string,
    private readonly filterRelevantTemporal: (
      temporal: TemporalAnalysis,
      reasoning: MultiModalReasoningResult,
    ) => string | null,
  ) {}


  /**
   * The confidence report for an answer whose confidence could not be checked
   * against KEY's track record: the reasoning's own estimate, bounded as
   * calibrateConfidence bounds it, saying so in its reasoning and caveats.
   */
  uncalibratedConfidence(
    statement: string,
    rawConfidence: number,
  ): ConfidenceReport {
    return {
      statement,
      confidence:
        Math.round(Math.max(0.05, Math.min(0.99, rawConfidence)) * 100) / 100,
      reasoning:
        "the reasoning's own estimate; I could not check it against my track record this time",
      supportingEvidence: [],
      caveats: ['This confidence is not calibrated against my track record.'],
      historicalAccuracy: 0.5,
    };
  }

  /**
   * Derive endocrine signals from what this pass through the pipeline observed.
   *
   * Every signal carries its evidence, because the endocrine service refuses
   * unexplained pushes — a disposition KEY cannot justify is one it should not
   * hold.
   *
   * Note what is deliberately NOT here: nothing derived from the user's tone or
   * the emotional state of the conversation. A frustrated user is not evidence
   * that the business is at risk, and letting mood drive standing disposition
   * is precisely how a system stops being evidence-based.
   */
  deriveEndocrineSignals(
    body: BodyState,
    permitted: boolean,
    rawConfidence: number,
    calibratedConfidence: number,
    weakSignalCount: number,
  ): EndocrineSignal[] {
    const signals: EndocrineSignal[] = [];

    if (body.unreachableCount > 0 || body.integrity < 1) {
      const impaired = body.readings.filter((r) => r.unreachable || !r.healthy);
      signals.push({
        hormone: 'malaise',
        // Scaled by how much of the body is affected, so one flaky organ does
        // not read the same as half the system being down.
        magnitude: (1 - body.integrity) * 0.5,
        reason: `${impaired.length}/${body.totalCount} subsystems impaired (${impaired
          .map((r) => r.organName)
          .slice(0, 3)
          .join(', ')})`,
      });
    }

    if (!permitted) {
      signals.push({
        hormone: 'cortisol',
        magnitude: 0.2,
        reason: 'ethical review flagged a recommendation in this session',
        modules: WHOLE_CONTEXT_MODULES,
      });
    }

    // Metacognition marking the answer down is KEY catching its own
    // overconfidence. Sustained across queries, that warrants more hedging.
    const overconfidence = rawConfidence - calibratedConfidence;
    if (overconfidence > 0.15) {
      signals.push({
        hormone: 'humility',
        magnitude: Math.min(overconfidence, 0.3),
        reason:
          `calibration reduced confidence by ` +
          `${Math.round(overconfidence * 100)} points on this query`,
        modules: WHOLE_CONTEXT_MODULES,
      });
    }

    // Weak signals are early warnings by definition. Several at once is the
    // intuition layer noticing something before it is nameable.
    if (weakSignalCount >= 3) {
      signals.push({
        hormone: 'cortisol',
        magnitude: Math.min(weakSignalCount * 0.05, 0.25),
        reason: `${weakSignalCount} concurrent weak signals detected`,
        modules: WHOLE_CONTEXT_MODULES,
      });
    }

    return signals;
  }

  // ═══════════════════════════════════════════════════════════════
  //  MIND STATE DETERMINATION
  // ═══════════════════════════════════════════════════════════════

  /**
   * Determine KEY's mind state based on session activity and user emotion.
   *
   * The mind state influences which cognitive modes are prioritized:
   *   - 'active':   Normal operation, all layers engaged
   *   - 'alert':    User is stressed/urgent → focus on accuracy + speed
   *   - 'reflecting': Idle for 30min → background processing mode
   *   - 'dreaming': Night time (3AM) → creative cross-connection mode
   *   - 'learning': Educational questions → explanatory mode
   */
  determineMindState(
    session: CortexSession,
    emotion: EmotionalState,
  ): MindState {
    const now = new Date();
    const hour = now.getHours();
    const lastMessageTime = session.lastAccessedAt
      ? new Date(session.lastAccessedAt).getTime()
      : Date.now();
    const idleMinutes = (Date.now() - lastMessageTime) / (1000 * 60);

    // Check for educational/learning context
    const lastUserMessage = session.messages
      .filter((m) => m.role === 'user')
      .pop();
    const isEducational = lastUserMessage
      ? this.isEducationalQuery(lastUserMessage.content ?? '')
      : false;

    // Priority-ordered mind state determination
    if (isEducational) {
      return 'learning';
    }

    if (emotion.primary === 'stressed' || emotion.primary === 'urgent') {
      return 'alert';
    }

    if (emotion.primary === 'anxious' && emotion.intensity > 0.7) {
      return 'alert';
    }

    if (idleMinutes > 30) {
      return 'reflecting';
    }

    if (hour >= 2 && hour <= 5) {
      return 'dreaming';
    }

    // Default: active conscious processing
    return 'active';
  }

  // ═══════════════════════════════════════════════════════════════
  //  RESPONSE SYNTHESIS
  // ═══════════════════════════════════════════════════════════════

  /**
   * Synthesize the final conscious response from all layer outputs.
   *
   * Weaves together the main answer (reasoning), emotional tone
   * (emotion layer), ethical note (ethics), temporal context,
   * weak signals (intuition), and calibrated confidence (metacognition)
   * into a single coherent, transparent response.
   */
  synthesizeConsciousResponse(
    reasoning: MultiModalReasoningResult,
    emotion: EmotionalState,
    ethical: EthicalEvaluation,
    temporal: TemporalAnalysis,
    signals: WeakSignal[],
    calibratedConfidence: ConfidenceReport,
    emotionalResponse: KeyEmotionalResponse,
  ): ConsciousResponse {
    const synthesisStart = Date.now();
    const sections: string[] = [];

    // ── Main answer from the best reasoning chain ────────────────
    sections.push(reasoning.bestChain.conclusion);

    // ── Multi-modal reasoning summary ────────────────────────────
    if (reasoning.chains.length > 1) {
      sections.push('');
      sections.push('**My thinking process:**');
      for (const chain of reasoning.chains) {
        const modeEmoji = this.modeEmoji(chain.mode);
        sections.push(
          `${modeEmoji} **${this.capitalize(chain.mode)}** (${Math.round(chain.confidence * 100)}%): ${chain.conclusion.substring(0, 120)}`,
        );
      }
      if (reasoning.disagreements.length > 0) {
        sections.push('');
        sections.push('**Where my thinking diverged:**');
        reasoning.disagreements.forEach((d) => sections.push(`• ${d}`));
      }
    }

    // ── Emotional tone calibration ───────────────────────────────
    if (emotionalResponse.comfortMessage) {
      sections.push('');
      sections.push(emotionalResponse.comfortMessage);
    }

    // ── Ethical considerations ───────────────────────────────────
    if (ethical.explanation) {
      sections.push('');
      sections.push('**Ethical considerations:**');
      sections.push(ethical.explanation);

      if (ethical.alternativeActions && ethical.alternativeActions.length > 0) {
        sections.push('');
        sections.push('**Alternatives I considered:**');
        ethical.alternativeActions.forEach((a) => sections.push(`• ${a}`));
      }
    }

    // ── Temporal context (if relevant) ──────────────────────────
    const relevantTemporal = this.filterRelevantTemporal(temporal, reasoning);
    if (relevantTemporal) {
      sections.push('');
      sections.push('**Temporal context:**');
      sections.push(relevantTemporal);
    }

    // ── Weak signals (if relevant and high-impact) ──────────────
    const relevantSignals = signals.filter(
      (s) => s.potentialImpact === 'high' || s.potentialImpact === 'critical',
    );
    if (relevantSignals.length > 0) {
      sections.push('');
      sections.push('**Pattern signals I am monitoring:**');
      for (const signal of relevantSignals.slice(0, 3)) {
        sections.push(
          `• ${signal.description} (${signal.trend}, ${signal.potentialImpact} impact)`,
        );
      }
    }

    // ── Calibrated confidence statement ──────────────────────────
    sections.push('');
    sections.push(
      `**My confidence:** ${Math.round(calibratedConfidence.confidence * 100)}% — ${calibratedConfidence.reasoning}`,
    );

    if (calibratedConfidence.caveats.length > 0) {
      sections.push('');
      sections.push('**Caveats:**');
      calibratedConfidence.caveats.forEach((c) => sections.push(`• ${c}`));
    }

    // ── Build actions list from reasoning ────────────────────────
    const actions = this.extractActionsFromReasoning(reasoning);

    // ── Build meta information ───────────────────────────────────
    const totalTimeMs = Date.now() - synthesisStart + reasoning.reasoningTimeMs;
    const text = sections.join('\n');

    const response: ConsciousResponse = {
      text,
      emotion: emotionalResponse,
      reasoning,
      confidence: calibratedConfidence,
      ethical,
      temporalContext: temporal,
      actions,
      meta: {
        reasoningTimeMs: totalTimeMs,
        modelsUsed: reasoning.chains.map((c) => c.mode),
        tokensUsed: this.estimateTokens(text),
        cost: this.estimateCost(reasoning.chains.length),
      },
    };

    return response;
  }


  /**
   * Check if a query is educational in nature.
   */
  isEducationalQuery(query: string): boolean {
    const eduPatterns = [
      /how (do|does|can|should) (i|we|you)/i,
      /what (is|are|does) \w+ mean/i,
      /explain/i,
      /teach me/i,
      /why (is|are|do|does)/i,
      /what (if|would|happens)/i,
      /help me understand/i,
      /what (is|are) the (difference|benefits|steps)/i,
    ];
    return eduPatterns.some((p) => p.test(query));
  }


  /**
   * Extract actionable items from reasoning chains.
   */
  extractActionsFromReasoning(
    reasoning: MultiModalReasoningResult,
  ): Array<{ command: string; requiresApproval: boolean }> {
    const actions: Array<{ command: string; requiresApproval: boolean }> = [];

    for (const chain of reasoning.chains) {
      for (const step of chain.steps) {
        // Look for actionable language in reasoning steps
        const actionPatterns = [
          /(create|schedule|send|update|delete|generate|execute)\s+\w+/i,
          /(recommend|suggest)s?\s+(to\s+)?\w+/i,
          /(should|need to|must)\s+\w+/i,
        ];

        for (const pattern of actionPatterns) {
          const match = step.thought.match(pattern);
          if (match) {
            const command = match[0];
            const requiresApproval =
              chain.mode === 'strategic' ||
              chain.mode === 'counterfactual' ||
              step.thought.toLowerCase().includes('approval') ||
              step.thought.toLowerCase().includes('confirm');

            actions.push({ command, requiresApproval });
          }
        }
      }
    }

    // Deduplicate by command text
    const seen = new Set<string>();
    return actions.filter((a) => {
      if (seen.has(a.command)) return false;
      seen.add(a.command);
      return true;
    });
  }

  /**
   * Filter temporal context to only show relevant information.
   */


  /**
   * Create a fallback response when the pipeline fails.
   */
  createFallbackResponse(
    query: string,
    session: CortexSession,
    errorMessage: string,
  ): ConsciousResponse {
    this.logger.warn(
      `[Consciousness] Creating fallback response due to pipeline error`,
    );

    const safeMessage =
      `I encountered an issue while processing your request about "${query.substring(0, 40)}...". ` +
      `I'm operating in a simplified mode right now, but I'm still here to help. ` +
      `Could you try rephrasing your question?`;

    return {
      text: safeMessage,
      emotion: {
        adaptPersona: false,
        suggestedPersona: session.persona,
        toneAdjustment: {
          speed: 'normal',
          detail: 'normal',
          empathy: 0.8,
          urgency: 0.3,
        },
        shouldProactivelyHelp: false,
        comfortMessage:
          "Don't worry — even when I'm having trouble, I'll do my best to help you.",
      },
      reasoning: {
        chains: [],
        bestChain: {
          mode: 'analytical',
          steps: [
            {
              number: 1,
              thought: 'Pipeline encountered an error, falling back to safe mode',
              evidence: [],
              confidence: 0.5,
            },
          ],
          confidence: 0.5,
          conclusion: safeMessage,
          supportingEvidence: [],
          counterArguments: [],
          timeMs: 0,
        },
        consensus: 'Pipeline error — fallback mode activated',
        disagreements: [],
        overallConfidence: 0.5,
        reasoningTimeMs: 0,
      },
      confidence: {
        statement: query,
        confidence: 0.5,
        reasoning: 'Pipeline error — confidence is neutral due to fallback mode',
        supportingEvidence: [],
        caveats: [
          'Operating in fallback mode due to processing error',
          errorMessage,
        ],
        historicalAccuracy: 0.5,
      },
      ethical: {
        action: 'fallback_response',
        permitted: true,
        confidence: 1.0,
        principles: [
          {
            principle: 'safety',
            score: 1.0,
            explanation: 'Fallback mode prevents harmful incorrect outputs',
          },
          {
            principle: 'transparency',
            score: 1.0,
            explanation: 'User is informed about the processing issue',
          },
        ],
        stakeholders: [
          {
            stakeholder: 'user',
            impact: 'neutral',
            explanation: 'User receives a safe but limited response',
          },
        ],
        explanation:
          'Fallback mode is ethically sound — it prioritizes user safety over completeness.',
      },
      actions: [],
      meta: {
        reasoningTimeMs: 0,
        modelsUsed: ['fallback'],
        tokensUsed: 0,
        cost: 0,
      },
    };
  }

  /**
   * The answer for a person who may not read the full KEY context
   * (mayReadFullKeyContext): no step ran, so it carries no reasoning, no
   * figure and no proposed action, and `withheld` tells the caller so.
   */
  createWithheldResponse(query: string, session: CortexSession): ConsciousResponse {
    const text = this.withheldText;
    return {
      text,
      withheld: true,
      emotion: {
        adaptPersona: false,
        suggestedPersona: session.persona,
        toneAdjustment: { speed: 'normal', detail: 'normal', empathy: 0.5, urgency: 0 },
        shouldProactivelyHelp: false,
      },
      reasoning: {
        chains: [],
        bestChain: {
          mode: 'analytical',
          steps: [],
          confidence: 0,
          conclusion: text,
          supportingEvidence: [],
          counterArguments: [],
          timeMs: 0,
        },
        consensus: 'Not reasoned: the full KEY context is the business owner\'s',
        disagreements: [],
        overallConfidence: 0,
        reasoningTimeMs: 0,
      },
      confidence: {
        statement: query,
        confidence: 0,
        reasoning: 'No answer was reasoned',
        supportingEvidence: [],
        caveats: [],
        historicalAccuracy: 0.5,
      },
      ethical: {
        action: 'withhold_full_context',
        permitted: true,
        confidence: 1,
        principles: [
          {
            principle: 'data_privacy',
            score: 1,
            explanation: 'The full KEY context is served to the business owner only (D-129)',
          },
        ],
        stakeholders: [],
        explanation: 'The answer is withheld from a person who may not read the full KEY context.',
      },
      actions: [],
      meta: { reasoningTimeMs: 0, modelsUsed: [], tokensUsed: 0, cost: 0 },
    };
  }


  /** Emoji indicators for each reasoning mode */
  private modeEmoji(mode: ReasoningMode): string {
    const map: Record<ReasoningMode, string> = {
      analytical: '🔬',
      creative: '💡',
      critical: '🔍',
      strategic: '♟️',
      analogical: '🔗',
      counterfactual: '🔄',
      probabilistic: '📊',
    };
    return map[mode] ?? '🧠';
  }

  /** Capitalize first letter */
  private capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Rough token estimation (4 chars ≈ 1 token) */
  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  /** Rough cost estimation based on model chain count */
  private estimateCost(chainCount: number): number {
    // Approximate: $0.002 per 1K tokens, each chain ~500 tokens
    return Math.round(chainCount * 500 * 0.002 * 100) / 100;
  }
}
