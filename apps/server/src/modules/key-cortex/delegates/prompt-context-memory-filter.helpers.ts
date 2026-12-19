import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { userCanAccessBusiness } from '../../../core/auth/business.guard';
import { UnifiedMemoryRetrievalService } from '../unified-memory-retrieval.service';
import { MEMORY_CLASS_METADATA_KEY } from '../unified-memory.types';
import { DOCUMENT_EXTRACTION_CATEGORY } from '../../ai/ai-memory.service';
import type { MemoryClassFragmentMeta, MemoryFragment } from '../unified-memory.types';
import { financialProposalsWithProvenance, isFinancialProposal, isMoneyLabel, isMoneyMemoryEvent, PROPOSAL_CLASSIFY_SELECT, proposalTextStatesMoney, type ProposalFields } from '../../business-genome/key-genome/genome-finance-scope';
import { backstopTextStatesExpense, backstopTextStatesMoney, backstopTextStatesSecret, classifyAiMemoryForRead, classifyEmbeddingForRead, classifyTemporalMemoryForRead, evaluateMemoryClassAccess, getMemoryClassReadMode, logMemoryClassShadowDiff, type MemoryAccessDecision, type MemoryClassShadowDiffEntry, type MemoryReaderContext } from '../memory-class-read-projection';
import { PROMPT_MEMORY_HEADROOM, RecordFragment, isBusinessWideEventRecord, isPersonalKeyRecord, BUSINESS_WIDE_EVENT_TYPES, isPlainObject, eventPayloadOf, ModuleSight, NO_MODULE_SIGHT, readersModuleSight, genomeRowOf, isDocumentExtractionFragment, recordModulesOf, withinModuleSight, PROPOSAL_GENOME_SOURCES, proposalWord , cognitionMemoryLogger } from './prompt-context-sight.helpers';

/**
 * FU-KEY-MEMORY-MONEY-SIGHT (review SEC-W1FPMS-4): whether a fragment is the record of a KEY proposal: a
 * GOVERNANCE_DECISION record of either business-wide event store (the approval orchestrator's ledger row and its bridged
 * copies), or a genome record of a proposal.
 */
export function isProposalRecord(fragment: RecordFragment): boolean {
  if (isBusinessWideEventRecord(fragment)) return BUSINESS_WIDE_EVENT_TYPES.has(fragment.title ?? '');
  const row = genomeRowOf(fragment);
  return typeof row?.sourceType === 'string' && PROPOSAL_GENOME_SOURCES.has(row.sourceType);
}


/**
 * FU-KEY-MEMORY-MONEY-SIGHT (review SEC-W1FPMS-4; D-73/D-93: no member, no figure): what a memberless turn (a
 * contact-only position on the staff bridge, a SUPER_ADMIN who is no member, a removed member) renders of a proposal
 * record: its action, status and risk level, each only when it is one plain word, and nothing else. GOVERNANCE_DECISION
 * proposals stay business-wide, but their bridged copies carry the proposal's title (the Pro Auto monitor writes
 * '$12,345 outstanding across 7 invoices'), and a rejection its reason and the rejecter. The action and state are read
 * from the ledger row (its action column and `after`) or, for a bridged copy, from the ledger input it carries (its
 * action and `after`); a genome record of a proposal renders its event type. The fragment keeps its id, store, title
 * (the event type) and subject; its content and metadata are replaced.
 */
export function memberlessProposalView<F extends RecordFragment>(fragment: F): F {
  if (fragment.sourceType === 'genome_memory_event') {
    const action = proposalWord(genomeRowOf(fragment)?.eventType);
    return { ...fragment, title: action ?? 'KEY_ACTION_PROPOSAL', content: `proposal ${action ?? 'recorded'}`, metadata: { action } };
  }
  const payload = eventPayloadOf(fragment);
  // A bridged copy carries the whole ledger input (BusinessEventService.emit's): its own action and `after`.
  const copied = payload?.eventType === 'GOVERNANCE_DECISION' && isPlainObject(payload.after) ? payload : undefined;
  const state = copied ? (copied.after as Record<string, unknown>) : payload;
  const action = proposalWord(copied ? copied.action : fragment.sourceType === 'business_event' ? fragment.metadata?.action : payload?.action);
  const status = proposalWord(state?.status);
  const riskLevel = proposalWord(state?.riskLevel);
  const parts = [`proposal ${action ?? 'recorded'}`];
  if (status) parts.push(`status ${status}`);
  if (riskLevel) parts.push(`risk ${riskLevel}`);
  return { ...fragment, content: parts.join(', '), metadata: { action, status, riskLevel } };
}


/**
 * D-238: the ids a proposal record may name its KEY proposal by: its own subject (the ledger row, a genome outcome) and
 * the ledger input's subject, proposal and approval ids (a bridged or cognitive copy). The first that resolves is used.
 */
export function proposalIdsOf(fragment: RecordFragment): string[] {
  const ids: string[] = [];
  const own = (fragment as { entityId?: unknown }).entityId;
  if (typeof own === 'string' && own) ids.push(own);
  const payload = eventPayloadOf(fragment);
  for (const key of ['subjectId', 'proposalId', 'approvalId'] as const) {
    const v = payload?.[key];
    if (typeof v === 'string' && v) ids.push(v);
  }
  return [...new Set(ids)];
}


/** D-238: the proposal fields a record carries itself (the propose record's metadata; a genome outcome's metadata and title). */
export function proposalFieldsOfRecord(fragment: RecordFragment): ProposalFields | null {
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
  if (fragment.sourceType === 'genome_memory_event') {
    const m = isPlainObject(fragment.metadata) ? fragment.metadata : {};
    return {
      carriesMoney: bool(m.carriesMoney),
      actionType: str(m.actionType),
      module: str(m.module),
      toolName: str(m.toolName),
      title: fragment.title ?? null,
      executionResult: m.executionResult,
    };
  }
  const payload = eventPayloadOf(fragment);
  const copied = payload?.eventType === 'GOVERNANCE_DECISION' && isPlainObject(payload.metadata) ? payload.metadata : undefined;
  const ledger = fragment.sourceType === 'business_event' && isPlainObject(fragment.metadata?.metadata) ? (fragment.metadata!.metadata as Record<string, unknown>) : undefined;
  const m = (copied ?? ledger) as Record<string, unknown> | undefined;
  if (!m || (m.actionType === undefined && m.toolName === undefined && m.module === undefined && m.carriesMoney === undefined)) return null;
  return {
    carriesMoney: bool(m.carriesMoney),
    actionType: str(m.actionType),
    module: str(m.module),
    toolName: str(m.toolName),
    title: str(m.title),
    executionResult: m.executionResult,
  };
}


/** D-238: the free text a proposal record carries itself (a rejection reason, a title, a summary). */
export function recordTextMentionsMoney(fragment: RecordFragment): boolean {
  const texts: unknown[] = [];
  const collect = (o: unknown) => {
    if (!isPlainObject(o)) return;
    for (const key of ['reason', 'rejectionReason', 'failureReason', 'title', 'summary']) texts.push(o[key]);
  };
  const payload = eventPayloadOf(fragment);
  collect(payload);
  collect(payload?.metadata);
  collect(payload?.after);
  collect(fragment.metadata?.metadata);
  // The proposal vocabulary, as the proposal's own row is read (review of the Codex fixes, security MAJOR-1).
  return texts.some((t) => typeof t === 'string' && (isMoneyLabel(t) || proposalTextStatesMoney(t)));
}


/**
 * FU-PROPOSAL-REVENUE-SIGHT (owner ruling D-238; D-226, D-227, D-234): the ids of the proposal records among `fragments`
 * that a reader without revenue read may not be handed: the records of a financial proposal, judged by the underlying
 * KeyActionProposal row (its action type, module, tool and title) when it can be read, else by what the record carries;
 * a proposal that cannot be classified, or a read that fails, is withheld (fail closed). Status and risk level go with
 * the record, so they are no channel. Only proposals of `businessId` are read.
 */
export async function financialProposalRecordIds(
  prisma: PrismaService | undefined,
  businessId: string,
  fragments: ReadonlyArray<RecordFragment & { id: string }>,
  logger: Pick<Logger, 'warn'>,
  logTag: string,
): Promise<Set<string>> {
  const proposals = fragments.filter((f) => isProposalRecord(f));
  const withheld = new Set<string>();
  if (proposals.length === 0) return withheld;
  const ids = [...new Set(proposals.flatMap(proposalIdsOf))];
  // Round 4 (security minor 2): the row on every classify field, judged with the recommendation it was bridged from.
  let rows = new Map<string, boolean>();
  if (ids.length > 0) {
    try {
      const found = ((await prisma?.client.keyActionProposal.findMany({
        where: { businessId, id: { in: ids } },
        select: PROPOSAL_CLASSIFY_SELECT,
      })) ?? []) as Array<{ id: string } & ProposalFields>;
      const flags = await financialProposalsWithProvenance(prisma, businessId, found);
      rows = new Map(found.map((r, i) => [r.id, flags[i]]));
    } catch (err) {
      logger.warn(`[${logTag}] the KEY proposals behind the proposal records could not be read; they are withheld: ${err instanceof Error ? err.message : String(err)}`);
      for (const f of proposals) withheld.add(f.id);
      return withheld;
    }
  }
  for (const f of proposals) {
    const rowFinancial = proposalIdsOf(f).map((id) => rows.get(id)).find((r) => r !== undefined);
    const own = proposalFieldsOfRecord(f);
    // D-238 ("directly or indirectly"): withheld when the proposal row or the record's own fields (security review
    // MINOR-1: a record naming a money tool under a non-financial proposal's id) are financial, when neither can be
    // read, or when the record's own text (a rejection reason, a title or summary) states money.
    // Round 5 (security m2): a record that names a proposal whose row is not found is withheld, as memory and the
    // timeline withhold it; a record that names none is judged on its own fields (unclassifiable fails closed).
    const namesProposal = proposalIdsOf(f).length > 0;
    const financial =
      rowFinancial !== undefined
        ? rowFinancial || (own ? isFinancialProposal(own) : false)
        : namesProposal || !own || isFinancialProposal(own);
    if (financial || recordTextMentionsMoney(f)) withheld.add(f.id);
  }
  return withheld;
}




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


/**
 * W9-KEY-CORTEX-AUDIT, shared by W11-FLOW-PERCEPTION-SCOPE (review SEC-W11MC-3, D-130): the member whose own memory a
 * prompt may read. The requester when they own the business or hold a membership in it (BusinessGuard's own predicate,
 * userCanAccessBusiness), else nobody. No user (a turn that names no member: the Chatwoot support desk, the staff
 * bridge), a user who is no member (a platform SUPER_ADMIN passes BusinessGuard without one; a removed member), no
 * client to check with, or a check that cannot be made: nobody, so no per-member memory is read (fail closed).
 */
export async function promptMemoryReader(
  prisma: PrismaService | undefined,
  businessId: string,
  userId: string | null | undefined,
  logger: Pick<Logger, 'warn'> = cognitionMemoryLogger,
  logTag = 'promptMemory',
): Promise<string | null> {
  if (!userId || !prisma) return null;
  try {
    return (await userCanAccessBusiness(prisma, userId, businessId)) ? userId : null;
  } catch (err: unknown) {
    logger.warn(
      `[${logTag}][${businessId}] membership check failed, no episodic memory read: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}


/**
 * W11-FLOW-PERCEPTION-SCOPE (review SEC-W11MC-3, D-130): the fragments of a business-wide memory read that may render
 * into `reader`'s prompt, at most `limit` of them, in the order read. No KEY tool call's or KEY turn's record from the
 * business-wide stores (isPersonalKeyRecord: another member's tool answer, typed input, typed chat and KEY's answer to
 * them; a call is in its member's own episodic rows, a turn in their own cognition memory; review SEC-W11FPS-1/2), and
 * a cognition fragment only when its row is the reader's own (readersOwnCognitionMemory; a member-less row is nobody's
 * own, and no reader reads none). The read is expected to have asked for `limit` plus PROMPT_MEMORY_HEADROOM.
 *
 * W1F-PERCEPTION-MODULE-SCOPE (review SEC-W11FPS-3; D-71/D-146, D-57): and a business-wide event only when the reader
 * may read every module it names (withinModuleSight, by readersModuleSight: their membership's module levels; no
 * reader has none). An owner's expense, a Stripe payment or an invoice total no longer reaches a member whose expenses
 * or revenue scope is none, nor a turn with no reader; a GOVERNANCE_DECISION proposal stays business-wide, and a record
 * that names no module needs every module (review SEC-W1FPMS-1). The membership is read only when an event names a
 * module. `moduleSight`, when given, replaces the reader's (a staff position's turn: review SEC-W1FPMS-2, COR-W1FPMS-2).
 *
 * FU-KEY-MEMORY-MONEY-SIGHT: a genome money memory event (FINANCE_GENOME, a finance-filed row, CROSS_DOMAIN, the
 * customer-sales snapshot: isMoneyMemoryEvent, by the row the fragment carries) needs revenue read, as the genome's REST
 * routes require (D-128, D-100; review SEC-W1FPMS-3). And a turn with no member reader (`reader` null: a contact-only
 * position on the staff bridge, a SUPER_ADMIN who is no member, a removed member) sees a proposal record as its action,
 * status and risk level only, never its title, a rejection reason or any figure (memberlessProposalView; D-73/D-93,
 * review SEC-W1FPMS-4); a member sees it whole.
 *
 * The one rule of KeyCortexPromptContextService.buildMemoryContext and the pipeline's chatMemoryFragments (POST
 * /cortex/chat and its stream) and of FlowOrchestratorService.buildPerceptionSection (POST
 * /ai/businesses/:id/flow/chat and its stream, the staff bridge).
 */
export function fragmentClassMetaOf(fragment: RecordFragment): MemoryClassFragmentMeta | undefined {
  const raw = fragment.metadata?.[MEMORY_CLASS_METADATA_KEY];
  return isPlainObject(raw) ? (raw as unknown as MemoryClassFragmentMeta) : undefined;
}


export function classifyPromptMemoryFragment(fragment: RecordFragment): {
  needsEvaluation: boolean;
  requiresSightLookup: boolean;
  evaluate: (ctx: MemoryReaderContext) => MemoryAccessDecision;
} {
  const classMeta = fragmentClassMetaOf(fragment);

  if (fragment.sourceType === 'ai_memory') {
    const category = typeof classMeta?.category === 'string'
      ? classMeta.category
      : typeof fragment.title === 'string'
        ? fragment.title
        : '';
    const key = typeof classMeta?.key === 'string' ? classMeta.key : '';
    const classified = classifyAiMemoryForRead({
      category,
      key,
      value: fragment.content ?? null,
      source: classMeta?.source ?? null,
      dataClass: classMeta?.dataClass ?? null,
      moduleScope: classMeta?.moduleScope ?? null,
    });
    const isDocExtraction = category === DOCUMENT_EXTRACTION_CATEGORY || isDocumentExtractionFragment(fragment);
    const texts = [category, key, fragment.content];
    const hasBackstop =
      texts.some((t) => backstopTextStatesMoney(t) || backstopTextStatesSecret(t)) ||
      (!isDocExtraction && texts.some((t) => backstopTextStatesExpense(t)));
    return {
      needsEvaluation: true,
      requiresSightLookup:
        classified.dataClass !== 'GENERAL' ||
        classified.moduleScope.length > 0 ||
        classified.invalidDataClass === true ||
        classified.invalidModuleScope === true ||
        hasBackstop,
      evaluate: (ctx) =>
        evaluateMemoryClassAccess(
          {
            dataClass: classified.dataClass,
            moduleScope: classified.moduleScope,
            invalidDataClass: classified.invalidDataClass,
            invalidModuleScope: classified.invalidModuleScope,
            hasOwnerColumn: false,
            backstopTexts: texts,
            skipExpenseBackstop: isDocExtraction,
          },
          ctx,
        ),
    };
  }

  if (fragment.sourceType === 'temporal_flow_memory') {
    const classified = classifyTemporalMemoryForRead({
      entityType: classMeta?.entityType ?? fragment.entityType ?? 'business',
      entityId: classMeta?.entityId ?? null,
      type: classMeta?.type ?? fragment.title ?? null,
      sourceModule: classMeta?.sourceModule ?? null,
      sourceEventIds: classMeta?.sourceEventIds ?? [],
      metadata: fragment.metadata,
      content: fragment.content ?? null,
      dataClass: classMeta?.dataClass ?? null,
      moduleScope: classMeta?.moduleScope ?? null,
    });
    const texts = [classMeta?.entityType ?? fragment.entityType, classMeta?.type ?? fragment.title, classMeta?.sourceModule, fragment.content];
    const hasBackstop = texts.some(
      (t) => backstopTextStatesMoney(t) || backstopTextStatesExpense(t) || backstopTextStatesSecret(t),
    );
    return {
      needsEvaluation: true,
      requiresSightLookup:
        classified.dataClass !== 'GENERAL' ||
        classified.moduleScope.length > 0 ||
        classified.invalidDataClass === true ||
        classified.invalidModuleScope === true ||
        hasBackstop,
      evaluate: (ctx) =>
        evaluateMemoryClassAccess(
          {
            dataClass: classified.dataClass,
            moduleScope: classified.moduleScope,
            invalidDataClass: classified.invalidDataClass,
            invalidModuleScope: classified.invalidModuleScope,
            hasOwnerColumn: false,
            backstopTexts: texts,
            unclassifiedRequiresAllModules: true,
          },
          ctx,
        ),
    };
  }

  if (fragment.sourceType === 'ai_memory_embedding') {
    const meta = isPlainObject(fragment.metadata) ? fragment.metadata : {};
    const semanticSource = isPlainObject(meta.semanticSource)
      ? (meta.semanticSource as { sourceType?: unknown })
      : undefined;
    const isDocExtraction = isDocumentExtractionFragment(fragment);
    const hasMemoryMeta = typeof meta.category === 'string' || typeof meta.type === 'string';
    const embSourceType =
      typeof classMeta?.source === 'string'
        ? classMeta.source
        : typeof semanticSource?.sourceType === 'string'
          ? semanticSource.sourceType
          : isDocExtraction || hasMemoryMeta
            ? 'memory'
            : 'unknown';
    const category =
      embSourceType === 'memory'
        ? typeof meta.category === 'string'
          ? meta.category
          : typeof meta.type === 'string'
            ? meta.type
            : isDocExtraction
              ? DOCUMENT_EXTRACTION_CATEGORY
              : ''
        : '';
    const effectiveMeta =
      isDocExtraction && embSourceType === 'memory' && typeof meta.category !== 'string' && typeof meta.type !== 'string'
        ? { ...meta, category: DOCUMENT_EXTRACTION_CATEGORY }
        : meta;
    // R1 Blocker 2: route EVERY ai_memory_embedding through classifyEmbeddingForRead (never fail-open to GENERAL).
    const classified = classifyEmbeddingForRead({
      sourceType: embSourceType,
      content: fragment.content ?? null,
      metadata: effectiveMeta,
      dataClass: classMeta?.dataClass ?? null,
      moduleScope: classMeta?.moduleScope ?? null,
    });
    const texts = [category, typeof meta.key === 'string' ? meta.key : '', fragment.content];
    const hasBackstop =
      texts.some((t) => backstopTextStatesMoney(t) || backstopTextStatesSecret(t)) ||
      (!isDocExtraction && texts.some((t) => backstopTextStatesExpense(t)));
    return {
      needsEvaluation: true,
      requiresSightLookup:
        classified.dataClass !== 'GENERAL' ||
        classified.moduleScope.length > 0 ||
        classified.invalidDataClass === true ||
        classified.invalidModuleScope === true ||
        hasBackstop,
      evaluate: (ctx) =>
        evaluateMemoryClassAccess(
          {
            dataClass: classified.dataClass,
            moduleScope: classified.moduleScope,
            invalidDataClass: classified.invalidDataClass,
            invalidModuleScope: classified.invalidModuleScope,
            hasOwnerColumn: false,
            backstopTexts: texts,
            skipExpenseBackstop: isDocExtraction,
          },
          ctx,
        ),
    };
  }

  // Defense in depth: even on non-class stores, secret-pattern text or SECRET_BEARING metadata is ALWAYS withheld.
  if (classMeta?.dataClass === 'SECRET_BEARING' || backstopTextStatesSecret(fragment.content)) {
    return {
      needsEvaluation: true,
      requiresSightLookup: false,
      evaluate: () => ({
        allowed: false,
        reason: classMeta?.dataClass === 'SECRET_BEARING' ? 'secret_bearing' : 'backstop_secret',
        effectiveDataClass: 'SECRET_BEARING',
        effectiveModuleScope: [],
      }),
    };
  }

  return {
    needsEvaluation: false,
    requiresSightLookup: false,
    evaluate: () => ({
      allowed: true,
      reason: 'non_class_store',
      effectiveDataClass: 'GENERAL',
      effectiveModuleScope: [],
    }),
  };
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
