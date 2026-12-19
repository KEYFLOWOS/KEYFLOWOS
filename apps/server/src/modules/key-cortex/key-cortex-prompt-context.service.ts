import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { userCanAccessBusiness } from '../../core/auth/business.guard';
import { KeyCortexContextService } from './key-cortex-context.service';
import { UnifiedMemoryRetrievalService } from './unified-memory-retrieval.service';
import { KeyCortexLearningService } from './key-cortex-learning.service';
import { CortexQuery, CortexContextSnapshot, CortexSession } from './key-cortex.types';
import { GatewayMessage } from '../ai/model-gateway.service';
import { readerSearchOptions } from '../ai/semantic-memory-sight';
import { type MemoryReaderContext } from './memory-class-read-projection';
import { PROMPT_MEMORY_FRAGMENTS, PROMPT_MEMORY_HEADROOM, isToolCallRecord, readersModuleSight, readsDocumentExtractions } from './delegates/prompt-context-sight.helpers';
import { readersOwnCognitionMemory, promptMemoryReader, readersOwnPromptMemory } from './delegates/prompt-context-memory-filter.helpers';

export { PROMPT_MEMORY_HEADROOM, isToolCallRecord, isKeyTurnRecord, isPersonalKeyRecord, BUSINESS_WIDE_MEMORY_SOURCES, EVENT_MODULES, eventModulesOf, modulesNamedBy, NO_MODULE_SIGHT, moduleSightOf, readersModuleSight, genomeModulesOf, isDocumentExtractionFragment, readsDocumentExtractions, recordModulesOf, withinModuleSight } from './delegates/prompt-context-sight.helpers';
export type { ModuleSight } from './delegates/prompt-context-sight.helpers';
export { isProposalRecord, memberlessProposalView, readersOwnCognitionMemory, promptMemoryReader, readersOwnPromptMemory } from './delegates/prompt-context-memory-filter.helpers';

/**
 * KeyCortexPromptContextService
 *
 * Builds the message array and contextual memory blocks for the LLM prompt.
 */
@Injectable()
export class KeyCortexPromptContextService {
  private readonly logger = new Logger(KeyCortexPromptContextService.name);

  constructor(
    // MEM-DOC-EXTRACTION-SIGHT orchestrator review (COR-MDX-2): every dependency named by token, so Nest resolves the
    // service, PrismaService included, even where no type metadata is emitted (this first one had no token).
    @Inject(KeyCortexContextService)
    private readonly contextService: KeyCortexContextService,
    @Optional()
    @Inject(UnifiedMemoryRetrievalService)
    private readonly unifiedMemory?: UnifiedMemoryRetrievalService,
    @Optional()
    @Inject(KeyCortexLearningService)
    private readonly learningService?: KeyCortexLearningService,
    // W9-KEY-CORTEX-AUDIT: reads whether the session's user is a member of the business
    // (episodicMemoryReader). Without it no episodic memory is read (fail closed).
    @Optional()
    @Inject(PrismaService)
    private readonly prisma?: PrismaService,
  ) {
    // COR-MDX-2: without it no member reads memory, so no owner sees an extraction: said at construction, not silently.
    if (!prisma) this.logger.error('KeyCortexPromptContextService built without PrismaService: prompt memory reads fail closed for every reader');
  }

  /**
   * Build the message array for the model gateway.
   */
  buildMessages(
    query: CortexQuery,
    context: CortexContextSnapshot,
    systemPrompt: string,
    session?: CortexSession,
    memoryContext?: {
      runningSummary?: string;
      aiMemory?: string;
      semanticMemory?: string;
      lessons?: string;
    },
  ): GatewayMessage[] {
    const messages: GatewayMessage[] = [];

    messages.push({
      role: 'system',
      content: systemPrompt,
    });

    const runningSummary = memoryContext?.runningSummary ?? session?.runningSummary;
    if (runningSummary) {
      messages.push({
        role: 'system',
        content: `=== CONVERSATION SUMMARY ===\n${runningSummary}\n===========================`,
      });
    }

    if (memoryContext?.aiMemory) {
      messages.push({
        role: 'system',
        content: memoryContext.aiMemory,
      });
    }

    if (memoryContext?.semanticMemory) {
      messages.push({
        role: 'system',
        content: memoryContext.semanticMemory,
      });
    }

    if (memoryContext?.lessons) {
      messages.push({
        role: 'system',
        content: memoryContext.lessons,
      });
    }

    const contextSummary = this.contextService.formatContextForPrompt(context);
    messages.push({
      role: 'system',
      content: contextSummary,
    });

    if (session && session.messages.length > 0) {
      const recentMessages = session.messages.slice(-10);
      for (const msg of recentMessages) {
        messages.push({
          role: msg.role === 'action_result' ? 'system' : msg.role,
          content: msg.content,
        });
      }
    }

    messages.push({
      role: 'user',
      content: query.text,
    });

    return messages;
  }

  /**
   * Build contextual memory block for the LLM prompt.
   *
   * W11-CORTEX-MEMORY-COGNITION review SEC-W11MC-1 (owner ruling D-130): `requesterId` is the member the turn is
   * read for (the pipeline's query.userId, the id chatMemoryFragments reads the same prompt's memory for), not the
   * member the session names: the WS key:chat handler hands the pipeline the client's session id unchecked, and
   * getOrCreateSession loads any session by id. No requester reads no per-member memory (fail closed).
   */
  async buildMemoryContext(
    businessId: string,
    session: CortexSession,
    requesterId: string | undefined,
  ): Promise<{
    runningSummary?: string;
    aiMemory?: string;
    semanticMemory?: string;
    lessons?: string;
  }> {
    const memoryContext: {
      runningSummary?: string;
      aiMemory?: string;
      semanticMemory?: string;
      lessons?: string;
    } = {};

    if (session.runningSummary) {
      memoryContext.runningSummary = session.runningSummary;
    }

    const currentQuery =
      session.messages.length > 0
        ? session.messages[session.messages.length - 1]?.content ?? ''
        : '';

    // W11-CORTEX-MEMORY-COGNITION (owner ruling D-130): the member this prompt is read for, once, for both
    // blocks below (the memory fragments and the learned lessons). Nobody when the requester is no member
    // of the business (W9-KEY-CORTEX-AUDIT, D-104 membership-only).
    // Review SEC-W11MC-1 (D-130): the requester, never session.userId: a turn on another member's session
    // reads the requester's own memory and lessons, as chatMemoryFragments does for the same prompt.
    const reader =
      this.unifiedMemory || this.learningService
        ? await this.episodicMemoryReader(businessId, requesterId)
        : null;

    let readerContext: MemoryReaderContext | undefined;

    if (this.unifiedMemory) {
      try {
        // W9-KEY-CORTEX-AUDIT: this block renders into one person's prompt, so its episodic memory
        // (AiExecutionLog and CortexActionLog rows: what someone asked KEY to do, tool answers
        // included) is that member's own (MemoryRetrievalOptions.userId), never every member's. A
        // session that names no member of the business reads none at all (fail closed). The
        // business-wide stores are not narrowed by member.
        //
        // Review SEC-W9KCA-2 / CR-W9KCA-4: but no tool call's record is taken from them
        // (isToolCallRecord): a call is in its member's own episodic rows. The headroom keeps the
        // prompt's fragment count when records are left out.
        //
        // W11-CORTEX-MEMORY-COGNITION (owner ruling D-130, SEC-W10CCS-R2 residual): a cognition-memory
        // fragment (what a member typed and KEY's answer to them) is kept only when its row is the
        // reader's own (readersOwnCognitionMemory, the pipeline's chatMemoryFragments rule); a member-less
        // row is nobody's own, and a reader who is no member reads none. The cognition headroom keeps the
        // fragment count when another member's rows are left out (CR-W10CCS-1).
        //
        // W11-FLOW-PERCEPTION-SCOPE (SEC-W11MC-3): both rules and the headroom are readersOwnPromptMemory and
        // PROMPT_MEMORY_HEADROOM, which the /ai flow chat's perception block keeps too.
        // MEM-DOC-EXTRACTION-SIGHT (D-234): the reader's module sight, read first, so the read takes document
        // extractions only for a reader with revenue read (no reader, none); readersOwnPromptMemory keeps that sight.
        const sight = await readersModuleSight(this.prisma, businessId, reader, this.logger, 'buildMemoryContext');
        readerContext = { reader, sight };
        const fragments = await this.unifiedMemory.retrieveContext(businessId, {
          query: currentQuery,
          limit: PROMPT_MEMORY_FRAGMENTS + PROMPT_MEMORY_HEADROOM,
          ...(reader ? { userId: reader } : { includeEpisodic: false }),
          documentExtractions: readsDocumentExtractions(sight, reader),
          readerContext,
          // MEM-UNIFIED-SEMANTIC-SIGHT (D-257, D-234): the semantic hits of the turn's query pass MEM-SEMANTIC-SIGHT's reader
          // projection before the read's limit (no database client: no sight, so no semantic hit).
          ...(this.prisma ? { semanticSight: readerSearchOptions(this.prisma, businessId, { reader, sight }, this.logger) } : {}),
        });
        const kept = await readersOwnPromptMemory(
          this.prisma,
          businessId,
          reader,
          fragments,
          PROMPT_MEMORY_FRAGMENTS,
          this.logger,
          'buildMemoryContext',
          sight,
        );

        if (kept.length > 0) {
          memoryContext.aiMemory = this.formatUnifiedMemory(kept);
        }
      } catch (err: any) {
        this.logger.warn(
          `[buildMemoryContext] Unified memory retrieval failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // W11-CORTEX-MEMORY-COGNITION, owner ruling D-130 option (A): the learned-lessons block carries only
    // lessons from the reader's own conversations (retrieveLessons' userId: their CognitionMemory rows);
    // another member's lessons and a member-less row's are not shown. A session that names no member of
    // the business reads no lessons at all (fail closed).
    if (this.learningService && reader) {
      try {
        if (!readerContext) {
          const sight = await readersModuleSight(this.prisma, businessId, reader, this.logger, 'buildMemoryContext');
          readerContext = { reader, sight };
        }
        const lessons = await this.learningService.retrieveLessons(
          businessId,
          currentQuery,
          {
            roleId: session.detectedRole,
            functionId: session.detectedFunction,
            limit: 3,
            userId: reader,
            readerContext,
          },
        );
        if (lessons.length > 0) {
          memoryContext.lessons =
            '=== LEARNED LESSONS ===\n' +
            lessons.map((l: string, i: number) => `${i + 1}. ${l}`).join('\n') +
            '\n========================';
        }
      } catch (err: any) {
        this.logger.warn(
          `[buildMemoryContext] Lesson retrieval failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return memoryContext;
  }

  /**
   * W9-KEY-CORTEX-AUDIT: the member whose episodic memory a prompt may read: the requester (review
   * SEC-W11MC-1: not the session's user) when they own the business or hold a membership in it
   * (BusinessGuard's own predicate, userCanAccessBusiness), else nobody. No user, a user who is no member
   * (a platform SUPER_ADMIN passes BusinessGuard without one; a removed member), or a check that cannot
   * be made: nobody, so no episodic memory is read. W11-FLOW-PERCEPTION-SCOPE: promptMemoryReader, shared
   * with the /ai flow chat's perception block.
   */
  private episodicMemoryReader(businessId: string, userId: string | undefined): Promise<string | null> {
    return promptMemoryReader(this.prisma, businessId, userId, this.logger, 'buildMemoryContext');
  }

  formatUnifiedMemory(fragments: any[]): string {
    const lines = [
      '=== RELEVANT MEMORY ===',
      ...fragments.map(
        (f, i) =>
          `${i + 1}. [${f.sourceType}] ${(f.title ?? 'memory').replace(/\n/g, ' ')}: ${(f.content ?? '').toString().slice(0, 250)}`,
      ),
      '========================',
    ];
    return lines.join('\n');
  }
}
