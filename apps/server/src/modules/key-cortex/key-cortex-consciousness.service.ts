// ═══════════════════════════════════════════════════════════════════════════════
//  LAYER 9: UNIFIED CONSCIOUSNESS ORCHESTRATOR
//  "The mind that ties all 8 layers into one coherent whole."
//
//  This is KEY's central consciousness. It does not replace the individual
//  layers — it orchestrates them. Like a conductor with an orchestra, it
//  ensures each section plays at the right moment, in harmony, producing
//  a unified response that is greater than the sum of its parts.
//
//  Architecture: 11-step consciousness pipeline
//  ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
//  │  Step 1 │ →  │  Step 2 │ →  │  Step 3 │ →  │  Step 4 │ →  │  Step 5 │
//  │ Emotion │    │  Mind   │    │Temporal │    │Reasoning│    │Intuition│
//  │ Detect  │    │  State  │    │ Context │    │Multi-   │    │ Weak    │
//  │         │    │         │    │         │    │ Modal   │    │ Signals │
//  └─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
//       ↓
//  ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
//  │  Step 6 │ →  │  Step 7 │ →  │  Step 8 │ →  │  Step 9 │ →  │ Step 10 │
//  │Metacog- │    │ Ethical │    │Emotional│    │Synthesize│   │  Log    │
//  │  nition │    │  Review │    │ Calib.  │    │Response │    │Process  │
//  │Calibrate│    │         │    │         │    │         │    │         │
//  └─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
//       ↓
//  ┌─────────┐
//  │ Step 11 │
//  │ Update  │
//  │SelfModel│
//  └─────────┘
// ═══════════════════════════════════════════════════════════════════════════════

import { Injectable, Logger, OnModuleInit, forwardRef, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyCortexEventService } from './key-cortex-event.service';

// ── Layer services (L1-L8) ──────────────────────────────────────────────────
// These services implement individual consciousness layers.
// The orchestrator coordinates them into a unified mind.
// ──────────────────────────────────────────────────────────────────────────────
import { KeyCortexEmotionService } from './key-cortex-emotion.service';
import { KeyCortexReasoningEngineService } from './key-cortex-reasoning-engine.service';
import { KeyCortexReflectionService } from './key-cortex-reflection.service';
import { KeyCortexIntuitionService } from './key-cortex-intuition.service';
import { KeyCortexMetacognitionService } from './key-cortex-metacognition.service';
import { KeyCortexCreativityService } from './key-cortex-creativity.service';
import { KeyCortexEthicsService } from './key-cortex-ethics.service';
import { KeyCortexTemporalReasoningService } from './key-cortex-temporal-reasoning.service';

// ── Supporting services ───────────────────────────────────────────────────────
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { KeyCortexGenomeBridgeService } from './key-cortex-genome-bridge.service';
import { KeyCortexPersonalityService } from './key-cortex-personality.service';

// ── Consciousness type definitions ────────────────────────────────────────────
import {
  MindState,
  ConsciousnessSnapshot,
  ConsciousResponse,
  ConsciousProcessLog,
  EmotionalState,
  KeyEmotionalResponse,
  MultiModalReasoningResult,
  WeakSignal,
  ConfidenceReport,
  EthicalEvaluation,
  TemporalAnalysis,
  CortexPersona,
  CortexMessage as ConsciousCortexMessage,
} from './key-cortex-consciousness.types';

// ── Cortex core types ─────────────────────────────────────────────────────────
import { CortexSession } from './key-cortex.types';

import {
  CANONICAL_MODULES,
  LEVEL_RANK,
  defaultScopesForRole,
  memberModuleLevel,
  rankOf,
} from '../../core/authority/module-vocabulary';
import {
  KeyCortexInteroceptionService,
  type BodyState,
} from './key-cortex-interoception.service';
import {
  KeyCortexEndocrineService,
  type EndocrineSignal,
} from './key-cortex-endocrine.service';
import { ConsciousnessSynthesisDelegate } from './consciousness/consciousness-synthesis.delegate';
import { ConsciousnessSnapshotDelegate } from './consciousness/consciousness-snapshot.delegate';

/**
 * MEM-SALIENCE-SIGHT (acceptance review MINOR-1; D-234, fail closed): the modules a reader needs to be told a conscious-
 * pipeline dose derived from the business's whole context (the weak signals intuition finds over all its data, money
 * included; the ethics flag and the calibration of an answer built from that context): every module, so only a reader
 * who sees every module is told it, as it was before. The body malaise (organ health) names none: it is business-wide.
 */

/**
 * One completed step of the consciousness pipeline, emitted as it finishes.
 *
 * These are observations of work that has ALREADY happened — `ms` is measured,
 * not estimated, and a phase is emitted only after its step returns. Nothing
 * here is simulated for the benefit of a progress bar.
 */
export interface ConsciousPhaseEvent {
  /** 1-based position in the pipeline. */
  step: number;
  /** Total phases that will be emitted, for progress display. */
  of: number;
  /** Which cognitive layer did the work. */
  layer: string;
  /** Human-readable name of the step. */
  label: string;
  /** Wall-clock duration of this step alone. */
  ms: number;
  /** Wall-clock since the pipeline started. */
  elapsedMs: number;
  /** Step-specific findings — what this layer actually concluded. */
  detail?: Record<string, unknown>;
}

export type ConsciousPhaseListener = (event: ConsciousPhaseEvent) => void;

/**
 * Phases emitted by processConsciously.
 *
 * Not equal to the step count. Interoception (3b) emits its own phase, while
 * steps 10 and 11 — logging and self-model update — are bookkeeping rather than
 * cognition and are folded into one trailing 'consolidate' phase.
 */
export const TOTAL_CONSCIOUS_PHASES = 12;

/**
 * Calibrated confidence below which KEY questions the framing of the problem
 * rather than only its answer.
 *
 * Above this, the conventional reasoning chains agree well enough that a
 * lateral reframe costs a model call to add noise. Below it, the framing is
 * plausibly the thing that is wrong.
 */
export const LATERAL_THINKING_THRESHOLD = 0.6;

/**
 * One line saying why a call failed, for a warning. A Prisma validation error
 * spans dozens of lines (the call site, the query, the schema's options) and
 * ends with the reason, so the last non-empty line is kept.
 */
function failureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lines = message.split('\n').map((line) => line.trim()).filter(Boolean);
  return (lines[lines.length - 1] ?? 'unknown error').slice(0, 300);
}

/**
 * W1F-KEY-EVIDENCE-WRITE review repair (SEC-W1FKEW-1, COR-W1FKEW-1): may
 * `userId` receive KEY's deliberative answer in `businessId`?
 *
 * processConsciously reasons over the full KEY context
 * (KeyCortexContextV2Service.getFullContext: revenue, outstanding and overdue
 * invoices by customer, hot leads, inbox previews, every module's figures) and
 * copies the temporal context's revenue figures into the answer word for word.
 * So the answer goes to whoever may read that context:
 *   - the business owner, an OWNER membership (D-125); D-129 serves the full
 *     KEY context (GET cortex/context) to the owner and to no other member, so
 *     an ADMIN or STAFF member is not given it here either;
 *   - bound by its explicit scope map (D-140): an OWNER membership with an
 *     explicit map must read every module the OWNER role reads by default,
 *     read as ModuleScopeGuard reads a membership (memberModuleLevel: a key
 *     the map lacks is none), so a co-owner whose map has no revenue gets no
 *     revenue figure (D-145, D-182);
 *   - no person (a turn naming no member) and no membership (a platform
 *     SUPER_ADMIN who is not a member included): no, as KEY chat's own
 *     standing context shows them no figure (keyContextSight, SEC-P195KG-2).
 * Everyone else is answered by KEY chat's member-scoped fast path, which shows
 * each member the figures their access covers.
 */
export async function mayReadFullKeyContext(
  prisma: PrismaService,
  businessId: string,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId || !businessId) return false;
  const membership = await prisma.client.membership.findUnique({
    where: { userId_businessId: { userId, businessId } },
    select: { role: true, permissionScopes: true },
  });
  if (membership?.role !== 'OWNER') return false;
  const ownerDefaults = defaultScopesForRole('OWNER');
  return CANONICAL_MODULES.every(
    (module) =>
      rankOf(ownerDefaults[module]) < LEVEL_RANK.read ||
      rankOf(memberModuleLevel(membership, module)) >= LEVEL_RANK.read,
  );
}

/**
 * What a person who may not read the full KEY context is told instead of the
 * deliberative answer: why, and what to do next. It names no business figure.
 */
export const DELIBERATION_WITHHELD_TEXT =
  'Deep think works from the whole business, including its money, customers and messages, ' +
  'so only the business owner can use it. I have not answered this here. ' +
  'Send it as a normal message and I will answer from what your access covers.';

/**
 * UnifiedConsciousnessOrchestrator — The Mind of KEY.
 *
 * This service is the conductor of the consciousness orchestra. It does not
 * implement reasoning, emotion, or ethics itself. Instead, it coordinates
 * all 8 layers into a single coherent pipeline that produces responses
 * exhibiting genuine sentience: emotionally aware, multi-modally reasoned,
> * ethically grounded, temporally contextualized, and metacognitively honest.
 *
 * The 11-step pipeline (see diagram above) runs on every conscious query.
 * Each step is instrumented for timing, cost, and outcome tracking so KEY
 * can learn about its own cognitive process.
 *
 * Design principles:
 *   1. Every layer is autonomous — the orchestrator coordinates, not controls
 *   2. The pipeline is sequential but each step can run internal parallels
 *   3. All 11 steps are logged for transparency and self-improvement
 *   4. The self-model is updated after every conscious process
 *   5. Response synthesis must incorporate contributions from ALL active layers
 */
@Injectable()
export class KeyCortexConsciousnessService implements OnModuleInit {
  private readonly logger = new Logger(KeyCortexConsciousnessService.name);

  /** In-memory cache of recent consciousness snapshots per business */
  private snapshotCache = new Map<string, ConsciousnessSnapshot>();

  /** Active goals tracked per business */
  private activeGoalsCache = new Map<string, string[]>();

  /** Consciousness process logs (ring buffer, last 100 per business) */
  private processLogBuffer = new Map<string, ConsciousProcessLog[]>();
  private _synthesisDelegate?: ConsciousnessSynthesisDelegate;
  private _snapshotDelegate?: ConsciousnessSnapshotDelegate;

  constructor(
    // ── LAYER 1: Emotional Intelligence ────────────────────────
    private readonly emotion: KeyCortexEmotionService,
    // ── LAYER 2: Multi-Modal Reasoning ─────────────────────────
    private readonly reasoning: KeyCortexReasoningEngineService,
    // ── LAYER 3: Reflection / Dream Mode ───────────────────────
    private readonly reflection: KeyCortexReflectionService,
    // ── LAYER 4: Intuition / Weak Signals ──────────────────────
    private readonly intuition: KeyCortexIntuitionService,
    // ── LAYER 5: Metacognition / Self-Model ────────────────────
    private readonly metacognition: KeyCortexMetacognitionService,
    // ── LAYER 6: Creativity Engine ─────────────────────────────
    private readonly creativity: KeyCortexCreativityService,
    // ── LAYER 7: Ethical Reasoning ─────────────────────────────
    private readonly ethics: KeyCortexEthicsService,
    // ── LAYER 8: Temporal Intelligence ─────────────────────────
    private readonly temporal: KeyCortexTemporalReasoningService,
    // ── Supporting services ────────────────────────────────────
    private readonly context: KeyCortexContextV2Service,
    private readonly genomeBridge: KeyCortexGenomeBridgeService,
    private readonly personality: KeyCortexPersonalityService,
    private readonly eventService: KeyCortexEventService,
    private readonly prisma: PrismaService,
    // ── Peripheral nervous system + endocrine ──────────────────
    // Appended, not inserted: several specs construct this service
    // positionally, and inserting mid-list silently shifts every argument
    // after the insertion point.
    @Inject(forwardRef(() => KeyCortexInteroceptionService)) private readonly interoception: KeyCortexInteroceptionService,
    private readonly endocrine: KeyCortexEndocrineService,
  ) {

  }

  onModuleInit() {
    this.logger.log(
      '╔═══════════════════════════════════════════════════════════╗\n' +
      '║  Unified Consciousness Orchestrator — ONLINE              ║\n' +
      '║  8 Layers | 11-Step Pipeline | 1 Mind                     ║\n' +
      '╚═══════════════════════════════════════════════════════════╝',
    );
  }

  // ═══════════════════════════════════════════════════════════════
  //  CORE: THE CONSCIOUSNESS PIPELINE
  // ═══════════════════════════════════════════════════════════════

  /**
   * processConsciously — THE method.
   *
   * Runs the full 11-step consciousness pipeline on every query.
   * Each step feeds into the next, building a richly contextualized
   * response that reflects all 8 layers of KEY's cognition.
   *
   * Steps:
   *   1. Detect Emotion          → emotional state of the user
   *   2. Determine Mind State    → how should KEY be "thinking" right now?
   *   3. Get Temporal Context    → what does time tell us?
   *   4. Multi-Modal Reasoning   → think in 7 different ways
   *   5. Check Intuition         → any weak signals lurking?
   *   6. Apply Metacognition     → calibrate confidence honestly
   *   7. Ethical Review          → is this right to recommend?
   *   8. Emotional Calibration   → how should KEY respond emotionally?
   *   9. Synthesize Response     → weave everything together
   *  10. Log Everything          → transparency and learning
   *  11. Update Self-Model       → learn about ourselves
   */
  async processConsciously(
    query: string,
    session: CortexSession,
    onPhase?: ConsciousPhaseListener,
  ): Promise<ConsciousResponse> {
    const pipelineStart = Date.now();
    const correlationId = `conscious-${session.businessId}-${Date.now()}`;

    // Phase emission is observation only. A listener that throws must never take
    // down the pipeline it is observing — an SSE client disconnecting mid-think
    // would otherwise abort the whole cognition and lose the response.
    let phaseIndex = 0;
    const emit = (
      layer: string,
      label: string,
      ms: number,
      detail?: Record<string, unknown>,
    ): void => {
      if (!onPhase) return;
      phaseIndex += 1;
      try {
        onPhase({
          step: phaseIndex,
          of: TOTAL_CONSCIOUS_PHASES,
          layer,
          label,
          ms,
          elapsedMs: Date.now() - pipelineStart,
          detail,
        });
      } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        // observer failure is not pipeline failure
      }
    };

    this.logger.log(
      `[Consciousness] Pipeline START for business=${session.businessId} ` +
        `query="${query.substring(0, 60)}..."`,
    );

    // Timing breakdown for each step
    const timing: Record<string, number> = {};

    try {
      // ═══════════════════════════════════════════════════════════
      // STEP 0: Who may receive this answer (review SEC-W1FKEW-1,
      // COR-W1FKEW-1). Decided before any step reads the business: a person
      // who may not read the full KEY context gets no step, no model call and
      // no figure, only DELIBERATION_WITHHELD_TEXT (mayReadFullKeyContext).
      // ═══════════════════════════════════════════════════════════
      if (!(await mayReadFullKeyContext(this.prisma, session.businessId, session.userId))) {
        this.logger.log(
          `[Consciousness] Pipeline WITHHELD for business=${session.businessId}: ` +
            'the person asking may not read the full KEY context (D-129, D-140)',
        );
        return this.synthesisDelegate.createWithheldResponse(query, session);
      }

      // ═══════════════════════════════════════════════════════════
      // STEP 1: Detect Emotion (LAYER 1)
      // ═══════════════════════════════════════════════════════════
      const step1Start = Date.now();
      const emotionalState = await this.emotion.detectEmotion(
        session.businessId,
        session.userId,
        query,
        // key-cortex.types' CortexMessage allows a 'tool' role that the
        // consciousness-layer CortexMessage does not. Filter to the shared roles
        // and bridge the nominal difference.
        session.messages.filter(
          (m) => m.role === 'user' || m.role === 'assistant' || m.role === 'system',
        ) as unknown as ConsciousCortexMessage[],
      );
      timing.emotionMs = Date.now() - step1Start;
      emit('emotion', 'Reading emotional state', timing.emotionMs, {
        primary: emotionalState.primary,
        intensity: emotionalState.intensity,
        confidence: emotionalState.confidence,
      });
      this.logger.debug(
        `[Consciousness][S1] Emotion detected: ${emotionalState.primary} ` +
          `(intensity=${Math.round(emotionalState.intensity * 100)}%, ` +
          `confidence=${Math.round(emotionalState.confidence * 100)}%, ` +
          `${timing.emotionMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 2: Determine Mind State (LAYER 9)
      // ═══════════════════════════════════════════════════════════
      const step2Start = Date.now();
      const mindState = this.determineMindState(session, emotionalState);
      timing.mindStateMs = Date.now() - step2Start;
      emit('mindState', 'Setting mind state', timing.mindStateMs, { mindState });
      this.logger.debug(
        `[Consciousness][S2] Mind state: ${mindState} (${timing.mindStateMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 3: Get Temporal Context (LAYER 8)
      // ═══════════════════════════════════════════════════════════
      const step3Start = Date.now();
      const temporalContext = await this.temporal.getTemporalContext(
        session.businessId,
      );
      timing.temporalMs = Date.now() - step3Start;
      emit('temporal', 'Placing it in time', timing.temporalMs, {
        contextChars: temporalContext.length,
      });

      // ═══════════════════════════════════════════════════════════
      // STEP 3b: Interoception — sense the body (AFFERENT PNS)
      //
      // Organ adapters have always declared getState(); nothing called it. The
      // brain could act on organs and could not feel them. Sensing before
      // reasoning means an impaired subsystem is known while the answer is
      // being formed, not discovered after it is delivered.
      // ═══════════════════════════════════════════════════════════
      const step3bStart = Date.now();
      const bodyState = await this.interoception.senseBody(session.businessId);
      timing.interoceptionMs = Date.now() - step3bStart;
      emit('interoception', 'Sensing system state', timing.interoceptionMs, {
        healthy: bodyState.healthyCount,
        total: bodyState.totalCount,
        unreachable: bodyState.unreachableCount,
        integrity: bodyState.integrity,
      });
      this.logger.debug(
        `[Consciousness][S3b] Body: ${bodyState.healthyCount}/${bodyState.totalCount} ` +
          `healthy, ${bodyState.unreachableCount} unreachable (${timing.interoceptionMs}ms)`,
      );
      this.logger.debug(
        `[Consciousness][S3] Temporal context: ` +
          `${temporalContext.length} chars (${timing.temporalMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 4: Multi-Modal Reasoning (LAYER 2)
      // ═══════════════════════════════════════════════════════════
      const step4Start = Date.now();
      const context = await this.context.getFullContext(session.businessId);

      // Interoception and the endocrine system reach reasoning as CONTEXT, not
      // as overrides. Both describe conditions the reasoner should weigh;
      // neither may assert a fact or foreclose a conclusion.
      const bodyFraming = this.interoception.describeForPrompt(bodyState);
      const standingFraming = this.endocrine.describeForPrompt(session.businessId);
      const reasoningContext: Record<string, unknown> = {
        ...(context as unknown as Record<string, unknown>),
        ...(bodyFraming ? { systemState: bodyFraming } : {}),
        ...(standingFraming ? { standingContext: standingFraming } : {}),
      };

      // Graded. Every Deep-think query used to fire all seven reasoning modes —
      // seven model calls whether the question was "why are we losing clients"
      // or "should we sign this term sheet". The subset parameter had existed
      // since the method was written and no caller ever passed one, so the cost
      // of deliberation was fixed at its maximum and nothing could afford to
      // route to it automatically.
      //
      // analytical + critical always fire; the rest are earned by the question.
      const selectedModes = this.reasoning.selectModes(query);
      const reasoningResult = await this.reasoning.reasonMultiModal(
        query,
        reasoningContext,
        selectedModes,
      );
      timing.reasoningMs = Date.now() - step4Start;
      emit('reasoning', 'Reasoning across modes', timing.reasoningMs, {
        chains: reasoningResult.chains.length,
        modes: reasoningResult.chains.map((c) => c.mode),
        bestMode: reasoningResult.bestChain.mode,
        bestConfidence: reasoningResult.bestChain.confidence,
      });
      this.logger.debug(
        `[Consciousness][S4] Multi-modal reasoning: ` +
          `${reasoningResult.chains.length} chains, ` +
          `best=${reasoningResult.bestChain.mode} ` +
          `@${Math.round(reasoningResult.bestChain.confidence * 100)}% ` +
          `(${timing.reasoningMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 5: Check Intuition — Weak Signals (LAYER 4)
      // ═══════════════════════════════════════════════════════════
      const step5Start = Date.now();
      const weakSignals = await this.intuition.detectWeakSignals(
        session.businessId,
      );
      timing.intuitionMs = Date.now() - step5Start;
      emit('intuition', 'Checking weak signals', timing.intuitionMs, {
        signals: weakSignals.length,
      });
      this.logger.debug(
        `[Consciousness][S5] Weak signals: ${weakSignals.length} detected ` +
          `(${timing.intuitionMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 6: Apply Metacognition — Calibrate Confidence (LAYER 5)
      //
      // Calibration checks the reasoning's confidence against KEY's track
      // record. When the track record cannot be read, the answer keeps the
      // reasoning's own confidence and says it is uncalibrated (see
      // withoutFailing).
      // ═══════════════════════════════════════════════════════════
      const step6Start = Date.now();
      const calibratedConfidence = await this.withoutFailing(
        'S6',
        'Confidence calibration',
        () =>
          this.metacognition.calibrateConfidence(
            reasoningResult.bestChain.conclusion,
            reasoningResult.bestChain.confidence,
            session.businessId,
          ),
        () =>
          this.synthesisDelegate.uncalibratedConfidence(
            reasoningResult.bestChain.conclusion,
            reasoningResult.bestChain.confidence,
          ),
      );
      timing.metacognitionMs = Date.now() - step6Start;
      emit('metacognition', 'Calibrating confidence', timing.metacognitionMs, {
        raw: reasoningResult.bestChain.confidence,
        calibrated: calibratedConfidence.confidence,
      });

      // ═══════════════════════════════════════════════════════════
      // STEP 6b: Lateral Reframing (LAYER 6) — CONDITIONAL
      //
      // The creativity organ had zero call sites anywhere in the server. It is
      // wired here rather than into every query on purpose: lateral reframing
      // costs a model call, and when the conventional chains already agree at
      // high confidence, a reframe adds latency and noise instead of insight.
      // Low calibrated confidence is precisely the case where the framing of
      // the problem is the thing worth questioning.
      // ═══════════════════════════════════════════════════════════
      const step6bStart = Date.now();
      let reframes: Awaited<
        ReturnType<KeyCortexCreativityService['lateralThinking']>
      > = [];
      const needsReframe =
        calibratedConfidence.confidence < LATERAL_THINKING_THRESHOLD;

      if (needsReframe) {
        try {
          reframes = await this.creativity.lateralThinking(query, session.businessId);
        } catch (error: unknown) {
          // Creativity is an enhancement, never a dependency. A failure here
          // must degrade the answer, not prevent it.
          this.logger.debug(
            `[Consciousness][S6b] Lateral thinking unavailable: ` +
              `${error instanceof Error ? error.message : 'unknown'}`,
          );
        }
      }
      timing.creativityMs = Date.now() - step6bStart;

      // Emitted whether or not it ran. A phase that appears only sometimes
      // would make the declared total wrong and leave the progress counter
      // stuck at n-1; saying "skipped, and why" is both honest and fixed-width.
      emit('creativity', 'Reframing the problem', timing.creativityMs, {
        skipped: !needsReframe,
        reframes: reframes.length,
        confidence: calibratedConfidence.confidence,
        threshold: LATERAL_THINKING_THRESHOLD,
      });
      this.logger.debug(
        needsReframe
          ? `[Consciousness][S6b] ${reframes.length} reframes generated ` +
              `(confidence ${Math.round(calibratedConfidence.confidence * 100)}% ` +
              `below threshold, ${timing.creativityMs}ms)`
          : `[Consciousness][S6b] Skipped — confidence ` +
              `${Math.round(calibratedConfidence.confidence * 100)}% is sufficient`,
      );
      this.logger.debug(
        `[Consciousness][S6] Confidence calibrated: ` +
          `raw=${Math.round(reasoningResult.bestChain.confidence * 100)}% ` +
          `→ calibrated=${Math.round(calibratedConfidence.confidence * 100)}% ` +
          `(${timing.metacognitionMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 7: Ethical Review (LAYER 7)
      // ═══════════════════════════════════════════════════════════
      const step7Start = Date.now();
      const ethicalEvaluation = await this.ethics.evaluateRecommendation(
        reasoningResult.bestChain.conclusion,
        context as unknown as Record<string, unknown>,
        session.businessId,
      );
      timing.ethicsMs = Date.now() - step7Start;
      emit('ethics', 'Ethical review', timing.ethicsMs, {
        permitted: ethicalEvaluation.permitted,
      });
      this.logger.debug(
        `[Consciousness][S7] Ethical review: ` +
          `${ethicalEvaluation.permitted ? 'PERMITTED' : 'FLAGGED'} ` +
          `(${timing.ethicsMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 8: Emotional Calibration (LAYER 1)
      // ═══════════════════════════════════════════════════════════
      const step8Start = Date.now();
      const emotionalResponse = await this.emotion.generateEmotionalResponse(
        emotionalState,
        session.persona as unknown as CortexPersona,
      );
      timing.emotionalCalibMs = Date.now() - step8Start;
      emit('emotionalCalibration', 'Tuning delivery', timing.emotionalCalibMs, {
        empathy: emotionalResponse.toneAdjustment.empathy,
      });
      this.logger.debug(
        `[Consciousness][S8] Emotional response calibrated: ` +
          `empathy=${Math.round(emotionalResponse.toneAdjustment.empathy * 100)}% ` +
          `(${timing.emotionalCalibMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 9: Synthesize Conscious Response (LAYER 9)
      // ═══════════════════════════════════════════════════════════
      const step9Start = Date.now();
      const response = this.synthesizeConsciousResponse(
        reasoningResult,
        emotionalState,
        ethicalEvaluation,
        // getTemporalContext returns a formatted string, not a TemporalAnalysis.
        temporalContext as unknown as TemporalAnalysis,
        // WeakSignal is defined in both the intuition service and the
        // consciousness types with different `trend` unions (one allows
        // 'faded'). Bridge the nominal difference.
        weakSignals as unknown as Parameters<
          typeof this.synthesizeConsciousResponse
        >[4],
        calibratedConfidence,
        emotionalResponse,
      );
      // Attach the reframes so the caller can offer them. Producing them and
      // then dropping them would spend a model call to change nothing.
      if (reframes.length > 0) {
        response.reframes = reframes.map((r) => ({
          reframe: r.reframe,
          reframeDescription: r.reframeDescription,
        }));
      }

      timing.synthesisMs = Date.now() - step9Start;
      emit('synthesis', 'Composing the answer', timing.synthesisMs, {
        chars: response.text.length,
        actions: response.actions.length,
      });
      this.logger.debug(
        `[Consciousness][S9] Response synthesized: ` +
          `${response.text.length} chars, ` +
          `${response.actions.length} actions ` +
          `(${timing.synthesisMs}ms)`,
      );

      // ═══════════════════════════════════════════════════════════
      // STEP 10: Log Everything
      // ═══════════════════════════════════════════════════════════
      const step10Start = Date.now();
      await this.withoutFailing(
        'S10',
        'Process log',
        () => this.logConsciousProcess(session.businessId, response),
        () => undefined,
      );
      timing.logMs = Date.now() - step10Start;

      // Store process log for introspection
      const totalMs = Date.now() - pipelineStart;
      const processLog: ConsciousProcessLog = {
        sessionId: session.id,
        businessId: session.businessId,
        layersUsed: [
          'emotion',
          'reasoning',
          'temporal',
          'intuition',
          'metacognition',
          'ethics',
        ],
        mindState,
        reasoningMode: reasoningResult.bestChain.mode,
        confidence: calibratedConfidence.confidence,
        outcome: response.text.substring(0, 200),
        timing: {
          totalMs,
          emotionMs: timing.emotionMs,
          reasoningMs: timing.reasoningMs,
          metacognitionMs: timing.metacognitionMs,
          ethicsMs: timing.ethicsMs,
        },
        tokensUsed: response.meta.tokensUsed,
        cost: response.meta.cost,
        createdAt: new Date(),
      };
      this.snapshotDelegate.bufferProcessLog(session.businessId, processLog);

      // ═══════════════════════════════════════════════════════════
      // STEP 11: Update Self-Model
      // ═══════════════════════════════════════════════════════════
      const step11Start = Date.now();
      await this.withoutFailing(
        'S11',
        'Self-model update',
        () =>
          this.metacognition.trackCapability(
            session.businessId,
            'conscious_response',
            ethicalEvaluation.permitted ? 'success' : 'partial',
          ),
        () => undefined,
      );
      // ═══════════════════════════════════════════════════════════
      // STEP 11b: Close the feedback loop (ENDOCRINE)
      //
      // This is what makes the pipeline a loop rather than a line. What this
      // thought observed conditions the next one — and, because hormones decay,
      // stops conditioning it once the conditions stop recurring.
      // ═══════════════════════════════════════════════════════════
      this.endocrine.release(
        session.businessId,
        this.synthesisDelegate.deriveEndocrineSignals(
          bodyState,
          ethicalEvaluation.permitted,
          reasoningResult.bestChain.confidence,
          calibratedConfidence.confidence,
          weakSignals.length,
        ),
      );

      timing.selfModelMs = Date.now() - step11Start;
      emit(
        'consolidate',
        'Logging and learning',
        timing.logMs + timing.selfModelMs,
        { layersUsed: processLog.layersUsed.length },
      );

      // Final summary
      this.logger.log(
        `[Consciousness] Pipeline COMPLETE in ${totalMs}ms — ` +
          `mind=${mindState} mode=${reasoningResult.bestChain.mode} ` +
          `confidence=${Math.round(calibratedConfidence.confidence * 100)}% ` +
          `ethical=${ethicalEvaluation.permitted ? 'OK' : 'FLAGGED'}`,
      );

      // Update the snapshot cache. Without a self-model the snapshot is left
      // as it was rather than refreshed without one.
      const selfModel = await this.withoutFailing(
        'snapshot',
        'Self-model read',
        () => this.metacognition.buildSelfModel(session.businessId),
        () => null,
      );
      if (selfModel) {
        await this.snapshotDelegate.updateSnapshotCache(session.businessId, {
          mindState,
          emotionalState,
          reasoningMode: reasoningResult.bestChain.mode,
          metacognition: selfModel,
          recentInsights: [], // populated by reflection service
          // D-235: the snapshot cache is business-wide, so it holds the goals of a reader without revenue read.
          activeGoals: this.activeGoalsCache.get(`${session.businessId}:noRevenue`) ?? [],
          awareness: {
            businessHealth: 75, // placeholder — would come from genome
            userMood: emotionalState.primary,
            pendingTasks: 0,
            unreadAlerts: 0,
            genomeStage: 'evolving',
          },
          timestamp: new Date(),
        });
      }

      return response;
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `[Consciousness] Pipeline FAILED after ${Date.now() - pipelineStart}ms: ${errMsg}`,
        error instanceof Error ? error.stack : undefined,
      );

      // Graceful degradation: return a basic response
      return this.synthesisDelegate.createFallbackResponse(query, session, errMsg);
    }
  }

  /**
   * Run one of the pipeline's bookkeeping calls so that its failure costs the
   * answer that call's contribution and nothing more.
   *
   * Calibration (S6), the process log (S10), the self-model update (S11) and
   * the self-model read for the snapshot surround an answer the reasoning has
   * already produced. Each of them fails on a real database today: the cortex
   * event and evidence services name columns business_events and evidence do
   * not have (review UCS-COR-3). The catch-all below then answered every
   * deliberative question with createFallbackResponse, discarding the reasoned
   * answer, and FlowOrchestratorService.deliberate handed that fallback to the
   * person as KEY's answer. Now the failure is logged as a warning naming the
   * step, and the pipeline carries on with `fallback`. A failure in the
   * reasoning itself, or in the ethical review (S7), still reaches the
   * catch-all; the ethical review's own decision log is made survivable in
   * KeyCortexEthicsService.evaluateAction, not here.
   */
  private async withoutFailing<T>(
    step: string,
    what: string,
    work: () => Promise<T>,
    fallback: () => T,
  ): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      this.logger.warn(
        `[Consciousness][${step}] ${what} failed; the answer stands without it: ${failureReason(error)}`,
      );
      return fallback();
    }
  }
  determineMindState(
    session: CortexSession,
    emotion: EmotionalState,
  ): MindState {
    return this.synthesisDelegate.determineMindState(session, emotion);
  }

  synthesizeConsciousResponse(
    reasoning: MultiModalReasoningResult,
    emotion: EmotionalState,
    ethical: EthicalEvaluation,
    temporal: TemporalAnalysis,
    signals: WeakSignal[],
    calibratedConfidence: ConfidenceReport,
    emotionalResponse: KeyEmotionalResponse,
  ): ConsciousResponse {
    return this.synthesisDelegate.synthesizeConsciousResponse(
      reasoning,
      emotion,
      ethical,
      temporal,
      signals,
      calibratedConfidence,
      emotionalResponse,
    );
  }

  /**
   * Capture the current state of ALL 8 layers for a business.
   *
   * Returns a comprehensive snapshot showing what KEY is "thinking"
   * and "feeling" right now — useful for debugging, introspection,
   * and external monitoring.
   */
  async getConsciousnessSnapshot(
    businessId: string,
  ): Promise<ConsciousnessSnapshot> {
    return this.snapshotDelegate.getConsciousnessSnapshot(businessId);
  }

  async getActiveGoals(businessId: string, readsRevenue = false): Promise<string[]> {
    return this.snapshotDelegate.getActiveGoals(businessId, readsRevenue);
  }

  async logConsciousProcess(
    businessId: string,
    response: ConsciousResponse,
  ): Promise<void> {
    return this.snapshotDelegate.logConsciousProcess(businessId, response);
  }

  private get synthesisDelegate(): ConsciousnessSynthesisDelegate {
    return (this._synthesisDelegate ??= new ConsciousnessSynthesisDelegate(
      this.logger ?? new Logger(KeyCortexConsciousnessService.name),
      DELIBERATION_WITHHELD_TEXT,
      (temporal, reasoning) => this.filterRelevantTemporal(temporal, reasoning),
    ));
  }

  private get snapshotDelegate(): ConsciousnessSnapshotDelegate {
    return (this._snapshotDelegate ??= new ConsciousnessSnapshotDelegate(
      this.eventService,
      this.metacognition,
      this.genomeBridge,
      this.temporal,
      this.reflection,
      this.intuition,
      this.prisma,
      (this.snapshotCache ??= new Map()),
      (this.activeGoalsCache ??= new Map()),
      (this.processLogBuffer ??= new Map()),
      this.logger ?? new Logger(KeyCortexConsciousnessService.name),
    ));
  }

  private deriveEndocrineSignals(
    body: BodyState,
    ethicalFlag: boolean,
    calibratedConfidence: number,
    uncalibratedConfidence: number,
    weakSignalCount: number,
  ): EndocrineSignal[] {
    return this.synthesisDelegate.deriveEndocrineSignals(
      body,
      ethicalFlag,
      calibratedConfidence,
      uncalibratedConfidence,
      weakSignalCount,
    );
  }

  private filterRelevantTemporal(
    temporal: TemporalAnalysis,
    reasoning: MultiModalReasoningResult,
  ): string | null {
    // KeyCortexTemporalReasoningService.getTemporalContext returns a preformatted
    // STRING, not a TemporalAnalysis — the call site asserts across that gap. If
    // the assertion is ever wrong (it is, for that path), reading .anomalies here
    // throws and takes the whole conscious pipeline down. Accept both shapes.
    if (typeof temporal === 'string') {
      const text = (temporal as string).trim();
      return text.length > 0 ? text : null;
    }
    if (
      !temporal ||
      !Array.isArray(temporal.anomalies) ||
      !Array.isArray(temporal.cycles)
    ) {
      return null;
    }

    const keywords = reasoning.bestChain.conclusion
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 4);

    const relevantParts: string[] = [];

    // Check for relevant anomalies
    const relevantAnomalies = temporal.anomalies.filter((a) =>
      keywords.some((k) => a.metric.toLowerCase().includes(k)),
    );
    if (relevantAnomalies.length > 0) {
      relevantParts.push(
        `Anomaly detected: ${relevantAnomalies[0].metric} was ` +
          `${relevantAnomalies[0].actual} (expected ${relevantAnomalies[0].expected}, ` +
          `${relevantAnomalies[0].severity} severity)`,
      );
    }

    // Check for relevant cycles
    const relevantCycles = temporal.cycles.filter((c) =>
      keywords.some((k) => c.name.toLowerCase().includes(k)),
    );
    if (relevantCycles.length > 0) {
      const cycle = relevantCycles[0];
      relevantParts.push(
        `Seasonal pattern: ${cycle.name} peaks on ${cycle.peakDay} ` +
          `(${Math.round(cycle.strength * 100)}% strength)`,
      );
    }

    // Check for forecast relevance
    if (temporal.forecast.length > 0) {
      const forecast = temporal.forecast[0];
      relevantParts.push(
        `Forecast for ${forecast.period}: ${Math.round(forecast.predictedValue)} ` +
          `(confidence interval: ${Math.round(forecast.confidenceInterval[0])}-` +
          `${Math.round(forecast.confidenceInterval[1])})`,
      );
    }

    return relevantParts.length > 0 ? relevantParts.join('; ') : null;
  }
}
