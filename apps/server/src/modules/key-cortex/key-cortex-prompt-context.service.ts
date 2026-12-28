import { Logger as __KfNfLogger, Injectable, Logger, Optional, Inject } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyCortexContextService } from './key-cortex-context.service';
import { UnifiedMemoryRetrievalService } from './unified-memory-retrieval.service';
import { KeyCortexLearningService } from './key-cortex-learning.service';
import type { MemoryFragment } from './unified-memory.types';
import { CortexQuery, CortexContextSnapshot, CortexSession } from './key-cortex.types';
import { GatewayMessage } from '../ai/model-gateway.service';
import { readerSearchOptions } from '../ai/semantic-memory-sight';
import {
  getMemoryClassReadMode,
  logMemoryClassShadowDiff,
  type MemoryClassShadowDiffEntry,
  type MemoryReaderContext,
} from './memory-class-read-projection';
import {
  PROMPT_MEMORY_FRAGMENTS,
  PROMPT_MEMORY_HEADROOM,
  NO_MODULE_SIGHT,
  isPersonalKeyRecord,
  isDocumentExtractionFragment,
  recordModulesOf,
  withinModuleSight,
  readersModuleSight,
  readsDocumentExtractions,
  cognitionMemoryLogger,
  type ModuleSight,
} from './delegates/prompt-context-sight.helpers';
import {
  promptMemoryReader,
  classifyPromptMemoryFragment,
  financialProposalRecordIds,
  isProposalRecord,
  memberlessProposalView,
} from './delegates/prompt-context-memory-filter.helpers';

export { PROMPT_MEMORY_HEADROOM, isKeyTurnRecord, isPersonalKeyRecord, BUSINESS_WIDE_MEMORY_SOURCES, EVENT_MODULES, eventModulesOf, modulesNamedBy, NO_MODULE_SIGHT, moduleSightOf, readersModuleSight, genomeModulesOf, isDocumentExtractionFragment, readsDocumentExtractions, recordModulesOf, withinModuleSight } from './delegates/prompt-context-sight.helpers';
export type { ModuleSight } from './delegates/prompt-context-sight.helpers';
export { isProposalRecord, memberlessProposalView, promptMemoryReader } from './delegates/prompt-context-memory-filter.helpers';

/**
 * KeyCortexPromptContextService
 *
 * Builds the message array and contextual memory blocks for the LLM prompt.
 */
/**
 * W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R2, shared by W11-CORTEX-MEMORY-COGNITION (owner ruling D-130):
 * which of the cognition-memory fragments among `fragments` are the reader's own rows
 * (CognitionMemory.userId, in this business). CognitionMemory is a per-member store (what a member typed,
 * verbatim, and KEY's whole answer to them, which can carry P&L figures another member may not see under
 * D-57) that UnifiedMemoryRetrievalService reads business-wide. A fragment does not carry its row's member,
 * so the rows are read by id. No reader, or no cognition fragment: none, and nothing is read. A row with no
 * member (KEY's own tool-outcome and action-outcome learning rows, a record of someone's tool call) is
 * nobody's own. A read that fails, or no client to read with: none (fail closed).
 *
 * Both prompt paths of POST /cortex/chat keep a cognition fragment only when its id is in this set: the
 * pipeline's chatMemoryFragments and KeyCortexPromptContextService.buildMemoryContext.
 */
export async function readersOwnCognitionMemory(
  prisma: PrismaService | undefined,
  businessId: string,
  reader: string | null,
  fragments: ReadonlyArray<Pick<MemoryFragment, 'id' | 'sourceType'>>,
  logger: Pick<Logger, 'warn'> = cognitionMemoryLogger,
  logTag = 'cognitionMemory',
): Promise<Set<string>> {
  const ids = fragments.filter((fragment) => fragment.sourceType === 'cognition_memory').map((fragment) => fragment.id);
  if (!reader || ids.length === 0 || !prisma) return new Set();
  try {
    const rows = await prisma.client.cognitionMemory.findMany({
      where: { id: { in: ids }, businessId, userId: reader },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  } catch (err: unknown) {
    logger.warn(
      `[${logTag}][${businessId}] cognition memory owner check failed, none of it read: ${err instanceof Error ? err.message : String(err)}`,
    );
    return new Set();
  }
}

export async function readersOwnPromptMemory<
  F extends Pick<MemoryFragment, 'id' | 'sourceType' | 'entityType' | 'title' | 'metadata'> & Partial<Pick<MemoryFragment, 'content'>>,
>(
  prisma: PrismaService | undefined,
  businessId: string,
  reader: string | null,
  fragments: ReadonlyArray<F>,
  limit: number,
  logger: Pick<Logger, 'warn'> = cognitionMemoryLogger,
  logTag = 'promptMemory',
  moduleSight?: ModuleSight,
): Promise<F[]> {
  const mode = getMemoryClassReadMode();
  const withoutKeyRecords = fragments.filter((fragment) => !isPersonalKeyRecord(fragment));
  // FU-PROPOSAL-REVENUE-SIGHT (D-238): the proposal records of a financial (or unclassifiable) proposal, classified first,
  // so a turn whose proposals are all non-financial still reads no membership.
  const financialProposals = await financialProposalRecordIds(prisma, businessId, withoutKeyRecords, logger, logTag);
  const classifications = mode === 'OFF' ? undefined : withoutKeyRecords.map((fragment) => classifyPromptMemoryFragment(fragment));
  // FU-KEY-MEMORY-MONEY-SIGHT (SEC-W1FPMS-3): a genome money memory event names revenue too (recordModulesOf).
  // MEM-CLASS-READ (P137): also check whether any classified memory row requires a module sight lookup.
  const namesAModule =
    financialProposals.size > 0 ||
    withoutKeyRecords.some((fragment, i) => recordModulesOf(fragment).length > 0 || Boolean(classifications?.[i]?.requiresSightLookup));
  // Review SEC-W1FPMS-2 / COR-W1FPMS-2: a staff position's turn hands the sight its position resolved (moduleSight);
  // every other turn's is its reader's membership (readersModuleSight).
  const [sight, own] = await Promise.all([
    moduleSight
      ? Promise.resolve(moduleSight)
      : namesAModule
        ? readersModuleSight(prisma, businessId, reader, logger, logTag)
        : Promise.resolve(NO_MODULE_SIGHT),
    readersOwnCognitionMemory(prisma, businessId, reader, withoutKeyRecords, logger, logTag),
  ]);
  // D-238: a reader without revenue read is handed a proposal record only when its proposal is non-financial (a memberless
  // turn then sees its action, status and risk level only, D-226).
  const readsRevenue = sight('revenue');

  const legacyAllows = (fragment: F): boolean => {
    // MEM-DOC-EXTRACTION-SIGHT (D-234): a turn with no member reader sees no document extraction, whatever its sight.
    if (reader === null && isDocumentExtractionFragment(fragment)) return false;
    if (!readsRevenue && financialProposals.has(fragment.id)) return false;
    if (!withinModuleSight(fragment, sight)) return false;
    if (fragment.sourceType === 'cognition_memory' && !own.has(fragment.id)) return false;
    return true;
  };

  const renderResult = (kept: F[]): F[] =>
    kept
      .slice(0, limit)
      // FU-KEY-MEMORY-MONEY-SIGHT (SEC-W1FPMS-4; D-73/D-93): a turn with no member reader sees a proposal as its action,
      // status and risk level only (memberlessProposalView); a member sees it whole (business-wide).
      .map((fragment) => (reader === null && isProposalRecord(fragment) ? memberlessProposalView(fragment) : fragment));

  if (mode === 'OFF') {
    return renderResult(withoutKeyRecords.filter(legacyAllows));
  }

  const readerCtx: MemoryReaderContext = { reader, sight };

  if (mode === 'SHADOW') {
    const legacyOut = withoutKeyRecords.filter(legacyAllows);
    try {
      let projectedCount = 0;
      const diffs: MemoryClassShadowDiffEntry[] = [];
      withoutKeyRecords.forEach((fragment, i) => {
        const leg = legacyAllows(fragment);
        const classCheck = classifications![i];
        const decision = classCheck.needsEvaluation
          ? classCheck.evaluate(readerCtx)
          : { allowed: true, reason: 'allowed', effectiveDataClass: 'GENERAL' as const, effectiveModuleScope: [] };
        const proj = leg && decision.allowed;
        if (proj) projectedCount += 1;
        if (leg !== proj) {
          diffs.push({
            id: fragment.id ?? 'unknown',
            store: fragment.sourceType,
            dataClass: decision.effectiveDataClass,
            moduleScope: decision.effectiveModuleScope,
            legacyAllowed: leg,
            projectedAllowed: proj,
            reason: decision.reason,
          });
        }
      });
      logMemoryClassShadowDiff({ warn: (m) => logger.warn(m), log: (m) => logger.warn(m) }, {
        path: `readersOwnPromptMemory:${logTag}`,
        businessId,
        readerPresent: reader !== null,
        totalCandidates: withoutKeyRecords.length,
        legacyCount: legacyOut.length,
        projectedCount,
        diffs,
      });
    } catch (__nfErr) { __kfNfLogger.warn(`[key-cortex-prompt-context.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      // Crash-isolated: shadow failure never impacts live prompt rendering.
    }
    return renderResult(legacyOut);
  }

  const projected = withoutKeyRecords.filter((fragment, i) => {
    if (!legacyAllows(fragment)) return false;
    const classCheck = classifications![i];
    return !classCheck.needsEvaluation || classCheck.evaluate(readerCtx).allowed;
  });
  return renderResult(projected);
}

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
        // reader's own (the pipeline's chatMemoryFragments rule); a member-less
        // row is nobody's own, and a reader who is no member reads none. The cognition headroom keeps the
        // fragment count when another member's rows are left out (CR-W10CCS-1).
        //
        // W11-FLOW-PERCEPTION-SCOPE (SEC-W11MC-3): both rules and the headroom are readersOwnPromptMemory and
        // PROMPT_MEMORY_HEADROOM, which the /ai flow chat's perception block keeps too.
        // MEM-DOC-EXTRACTION-SIGHT (D-234): the reader's module sight, read first, so the read takes document
        // extractions only for a reader with revenue read (no reader, none); readersOwnPromptMemory keeps that sight.
        const sight = await readersModuleSight(this.prisma, businessId, reader, this.logger, 'buildMemoryContext');
        readerContext = { reader, sight };
        const retrievalOptions = {
          query: currentQuery,
          limit: PROMPT_MEMORY_FRAGMENTS + PROMPT_MEMORY_HEADROOM,
          ...(reader ? { userId: reader } : { includeEpisodic: false }),
          documentExtractions: readsDocumentExtractions(sight, reader),
          readerContext,
          // MEM-UNIFIED-SEMANTIC-SIGHT (D-257, D-234): the semantic hits of the turn's query pass MEM-SEMANTIC-SIGHT's reader
          // projection before the read's limit (no database client: no sight, so no semantic hit).
          ...(this.prisma ? { semanticSight: readerSearchOptions(this.prisma, businessId, { reader, sight }, this.logger) } : {}),
        };
        let fragments: Awaited<ReturnType<UnifiedMemoryRetrievalService['retrieveContext']>>;
        let degradedChannels: string[] | undefined;
        if (typeof (this.unifiedMemory as Partial<UnifiedMemoryRetrievalService>).retrieveContextWithStatus === 'function') {
          const withStatus = await this.unifiedMemory.retrieveContextWithStatus(businessId, retrievalOptions);
          fragments = withStatus.fragments;
          degradedChannels = withStatus.degradedChannels;
        } else {
          fragments = await this.unifiedMemory.retrieveContext(businessId, retrievalOptions);
        }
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

        // MEM-HONEST-RETRIEVAL: always emit the status-bearing memory block when channel
        // status is known (or when fragments exist) so the model distinguishes an empty store
        // ("Nothing recorded about this") from a degraded retrieval channel ("Semantic search
        // is unavailable; keyword retrieval still ran"). The status line depends ONLY on
        // post-authorization `kept.length` and pure infrastructure degradation, NEVER on
        // pre-filter raw counts, so a STAFF reader's block is byte-identical whether
        // restricted items were withheld or never existed.
        if (kept.length > 0 || degradedChannels !== undefined) {
          memoryContext.aiMemory = this.formatUnifiedMemory(kept, { degradedChannels });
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
   * (BusinessGuard's own predicate), else nobody. No user, a user who is no member
   * (a platform SUPER_ADMIN passes BusinessGuard without one; a removed member), or a check that cannot
   * be made: nobody, so no episodic memory is read. W11-FLOW-PERCEPTION-SCOPE: promptMemoryReader, shared
   * with the /ai flow chat's perception block.
   */
  private episodicMemoryReader(businessId: string, userId: string | undefined): Promise<string | null> {
    return promptMemoryReader(this.prisma, businessId, userId, this.logger, 'buildMemoryContext');
  }

  formatUnifiedMemory(fragments: any[], meta?: { degradedChannels?: readonly string[] }): string {
    const degraded = meta?.degradedChannels ?? [];
    const semanticDegraded = degraded.includes('semanticMemory');
    let statusLine: string;
    if (semanticDegraded) {
      statusLine =
        fragments.length > 0
          ? 'Status: Semantic search is unavailable; keyword retrieval still ran.'
          : 'Status: Semantic search is unavailable; keyword retrieval still ran and found nothing recorded about this. Do not invent facts that are not recorded.';
    } else if (degraded.length > 0) {
      statusLine =
        fragments.length > 0
          ? 'Status: Some memory channels were temporarily unavailable; partial results returned.'
          : 'Status: Some memory channels were temporarily unavailable and nothing was recorded from available stores. Do not invent facts that are not recorded.';
    } else if (fragments.length === 0) {
      statusLine = 'Status: Nothing recorded about this. Do not invent facts that are not recorded.';
    } else {
      statusLine = 'Status: Memory retrieval complete.';
    }

    const lines = [
      '=== RELEVANT MEMORY ===',
      statusLine,
      ...fragments.map(
        (f, i) =>
          `${i + 1}. [${f.sourceType}] ${(f.title ?? 'memory').replace(/\n/g, ' ')}: ${(f.content ?? '').toString().slice(0, 250)}`,
      ),
      '========================',
    ];
    return lines.join('\n');
  }
}
