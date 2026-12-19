import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { v1ToolRefusalReason } from '../../ai/v1-tool-allowlist';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { CortexQuery, CortexResponse, CortexMessage, CortexSession, CortexContextSnapshot, CortexActionResult, CortexActionType } from '../key-cortex.types';
import { KeyCortexExecutorService } from '../key-cortex-executor.service';
import type { ConnectorCommand, ConnectorResult } from '../key-cortex-connector.types';
import { blockedCortexAction, pendingApprovalCortexAction } from '../key-cortex-batch-result.mapper';
import { KeyCortexGenomeBridgeService, AutonomyCheck } from '../key-cortex-genome-bridge.service';
import { AutonomyOrchestratorService } from '../../key-autonomy/autonomy-orchestrator.service';
import type { AutonomyVerdict } from '../../key-autonomy/autonomy-orchestrator.types';
import { KeyCortexMemoryRetrievalService } from '../key-cortex-memory-retrieval.service';
import { KeyCortexSessionService } from '../key-cortex-session.service';
import { readersModuleSight, readersOwnPromptMemory, readsDocumentExtractions } from '../key-cortex-prompt-context.service';
import { readerSearchOptions } from '../../ai/semantic-memory-sight';
import { userCanAccessBusiness } from '../../../core/auth/business.guard';
import { memberScopeMap } from '../../../core/authority/module-vocabulary';
import type { CortexMemberAuthority } from '../key-cortex.controller';
import { KeyCortexQualityService } from '../key-cortex-quality.service';
import { INPUT_SAFETY_POLICY_VERSION, evaluateInputSafetyPolicy, normalizeSafetyFindings, type InputSafetyPolicyDecision } from '../key-cortex-input-safety-policy';
import { GenomeEnrichedContext } from '../key-cortex-reasoning.types';
import type { MemoryFragment } from '../unified-memory.types';
import { CHAT_MEMORY_FRAGMENTS, CHAT_MEMORY_HEADROOM, toolCallName, MEMBER_AUTHORITY, type ParsedCommandDecision } from '../key-cortex-query-pipeline.service';

export interface KeyCortexQueryGovernanceHost {
  readonly autonomyOrchestrator?: AutonomyOrchestratorService;
  readonly genomeBridgeService?: KeyCortexGenomeBridgeService;
  isUsableAutonomyVerdict(verdict: unknown): boolean;
  readonly logger: Logger;
  memberCommandRefusals<C extends { module: string; action: string }>(commands: C[], query: CortexQuery): Promise<Map<C, string>>;
  turnAuthority(query: CortexQuery): Promise<CortexMemberAuthority | null>;
  memberToolCallRefusals(names: string[], query: CortexQuery): Promise<Map<string, string>>;
  logEvent(correlationId: string, step: string, data: Record<string, unknown>): Promise<void>;
  readonly prisma: PrismaService;
  memberAuthority(businessId: string, userId: string | undefined): Promise<CortexMemberAuthority | null>;
  episodicMemoryReader(businessId: string, userId: string | undefined): Promise<string | null>;
  readonly memoryRetrieval?: KeyCortexMemoryRetrievalService;
  readerContextForQuery(query: CortexQuery, logTag: string): Promise<import('../memory-class-read-projection').MemoryReaderContext>;
  readonly executorService?: KeyCortexExecutorService;
  readonly qualityService?: KeyCortexQualityService;
  readonly sessionService: KeyCortexSessionService;
  buildBlockedMessage(reason?: string): string;
}

export class KeyCortexQueryGovernanceDelegate {
  constructor(private readonly host: KeyCortexQueryGovernanceHost) {}

  // ── Autonomy helpers ──────────────────────────────────────

  /**
   * Evaluate a batch of parsed commands against the autonomy authority
   * (KF-EXEC-AUTH-FAIL-CLOSED-001, #155; V1-02 applies it to both
   * processQuery and streamQuery). A command is executable only when its
   * verdict is usable, allowed, needs no approval, is not tier 'manual', and
   * the command itself needs no approval.
   *
   * Fail closed: nothing parsed is executable until the whole batch has been
   * evaluated. An authority error, or an unusable verdict, may only narrow the
   * executable set, never widen it: the batch is atomic, so commands approved
   * before the failure are not kept either.
   *
   * `decisions` names, per command and in order, what the authority made of
   * it (V1-02 review repair): 'executable'; 'approval_required' (allowed, but
   * the verdict or the command needs approval); 'denied'; or, when the check
   * failed, 'failed_closed' for every command of the batch.
   */
  async evaluateParsedCommandAutonomy<
    C extends {
      module: string;
      action: string;
      parameters?: Record<string, unknown>;
      requiresApproval?: boolean;
    },
  >(
    commands: C[],
    query: CortexQuery,
    session: CortexSession,
    flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean },
    correlationId: string,
    path: 'processQuery' | 'streamQuery',
  ): Promise<{
    executable: C[];
    decisions: Array<ParsedCommandDecision<C>>;
    results: Record<string, AutonomyVerdict | AutonomyCheck>;
    error: string | null;
  }> {
    let executable: C[] = [];
    let decisions: Array<ParsedCommandDecision<C>> = [];
    const results: Record<string, AutonomyVerdict | AutonomyCheck> = {};
    let error: string | null = null;

    if (commands.length > 0) {
      try {
        const approvedCommands: C[] = [];
        const evaluated: Array<ParsedCommandDecision<C>> = [];

        for (const cmd of commands) {
          const actionKey = `${cmd.module}.${cmd.action}`;
          let autonomyCheck: AutonomyVerdict | AutonomyCheck;

          if (this.host.autonomyOrchestrator) {
            autonomyCheck = await this.host.autonomyOrchestrator.evaluateAction(
              query.businessId,
              actionKey,
              cmd.parameters ?? {},
              { proposedBy: query.userId, role: session.detectedRole },
            );
          } else if (flags.genomeV3Enabled && this.host.genomeBridgeService) {
            autonomyCheck = await this.host.genomeBridgeService.checkAutonomy(
              query.businessId,
              actionKey,
              cmd.parameters ?? {},
            );
          } else {
            autonomyCheck = {
              allowed: false,
              tier: 'manual',
              requiresApproval: true,
              reason: 'No autonomy oracle available',
            } as AutonomyCheck;
          }

          if (!this.host.isUsableAutonomyVerdict(autonomyCheck)) {
            throw new Error(`Unusable autonomy verdict for ${actionKey}`);
          }

          results[`${cmd.module}:${cmd.action}`] = autonomyCheck;

          const requiresApproval =
            ('requiresApproval' in autonomyCheck &&
              autonomyCheck.requiresApproval) ||
            ('tier' in autonomyCheck && autonomyCheck.tier === 'manual');
          const isAllowed =
            autonomyCheck.allowed &&
            !requiresApproval &&
            !cmd.requiresApproval;

          if (isAllowed) {
            approvedCommands.push(cmd);
          } else {
            this.host.logger.log(
              `[${path}][${correlationId}] Action ${actionKey} requires approval — autonomy: ${'reason' in autonomyCheck ? autonomyCheck.reason : ''}`,
            );
          }
          evaluated.push({
            command: cmd,
            disposition: isAllowed
              ? 'executable'
              : autonomyCheck.allowed
                ? 'approval_required'
                : 'denied',
            reason:
              autonomyCheck.reason ||
              (autonomyCheck.allowed
                ? 'Approval required'
                : 'Blocked by the autonomy authority'),
          });
        }

        // W10-CORTEX-CHAT-SCOPE (review SEC-W9MRK-3, owner ruling D-57): a command the authority
        // would run, or put up for approval, runs only for a member who may run it as a direct
        // command (memberCommandRefusals). A refused one is settled as 'denied' with its refusal,
        // before anything executes or is proposed. A member that cannot be read throws here, and
        // the whole batch fails closed in the catch below.
        const refusals = await this.host.memberCommandRefusals(
          evaluated
            .filter((decision) => decision.disposition !== 'denied')
            .map((decision) => decision.command),
          query,
        );
        for (const decision of evaluated) {
          const refusal = refusals.get(decision.command);
          if (refusal === undefined) continue;
          decision.disposition = 'denied';
          decision.reason = refusal;
          this.host.logger.warn(
            `[${path}][${correlationId}] Action ${decision.command.module}.${decision.command.action} refused for this member: ${refusal}`,
          );
        }

        executable = approvedCommands.filter((cmd) => !refusals.has(cmd));
        decisions = evaluated;
        this.host.logger.log(
          `[${path}][${correlationId}] Autonomy check: ${executable.length}/${commands.length} commands approved`,
        );
      } catch (err: unknown) {
        // The batch is atomic: commands approved before the failure are not
        // kept, because `executable` is only assigned above.
        error = err instanceof Error ? err.message : String(err);
        const reason = `Authority check failed closed; execution blocked for safety: ${error}`;
        decisions = commands.map((command) => ({
          command,
          disposition: 'failed_closed' as const,
          reason,
        }));
        this.host.logger.error(
          `[${path}][${correlationId}] Autonomy check failed, failing closed: ${executable.length}/${commands.length} parsed commands executable: ${error}`,
        );
      }
    }

    return { executable, decisions, results, error };
  }

  /**
   * W10-CORTEX-CHAT-SCOPE (review SEC-W9MRK-3; owner ruling D-57): why each of `commands` may not
   * run for the member the chat runs for, by the rule POST cortex/execute holds a direct command to
   * (cortexCommandRefusal: the action's own module write scope, the crm owner-only rule, a money
   * report's revenue:read, and deny by default for a module or an action the KEY capability registry
   * does not map or list). A parsed chat command, and a stream's detected action, run through the
   * same executor as a direct command (executeBatch); they ran after the autonomy authority alone, so
   * a member with revenue 'none' had finance.generate_pnl run and its P&L returned, and any member's
   * command ran whatever their module scopes.
   *
   * The member is read as CortexMemberAuthorityGuard reads it for that route (memberAuthority).
   * A requester with no membership in the business, who is no platform SUPER_ADMIN, has every
   * command refused (the guard refuses such a request: D-104, membership is the single rule). A read
   * that fails throws, so the caller fails the batch closed. No command, no read.
   */
  async memberCommandRefusals<C extends { module: string; action: string }>(
    commands: C[],
    query: CortexQuery,
  ): Promise<Map<C, string>> {
    const refusals = new Map<C, string>();
    if (commands.length === 0) return refusals;
    // Loaded on use: the controller module imports this service's own consumers (the
    // reasoning service), so a top-level import would be a cycle.
    const { cortexCommandRefusal } = await import('../key-cortex.controller');
    const authority = await this.host.turnAuthority(query);
    for (const command of commands) {
      const refusal = authority
        ? cortexCommandRefusal(authority, command.module, command.action)
        : `Not a member of this business: "${command.module}.${command.action}" runs only for a member of the business (D-104)`;
      if (refusal) refusals.set(command, refusal);
    }
    return refusals;
  }

  /**
   * W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (owner rulings D-71, D-57, D-73, D-104): the tool loop of
   * a chat turn (processQuery and its stream path), run on the model's tool calls the member may run.
   * KeyCortexToolLoopService runs each call through the registry (registry.execute), which reads no
   * membership, and a bridged flow tool dispatches with no principal (CORTEX_BRIDGE), so a STAFF member
   * with revenue 'none' had finance_profit_and_loss answer the P&L (D-57) and crm_list_contacts read the
   * whole contact book, both of which a plan refuses that member. Each call is now held to the rule the
   * plan queue holds a plan's member to before it dispatches a tool (memberToolCallRefusals).
   *
   * A refused call reaches neither the tool loop nor the model's follow-up; it is reported 'blocked'
   * with its refusal, and the refusal is said in the answer. The calls the member may run go through
   * the tool loop as before. No tool call, or none refused: the tool loop gets the turn's completion
   * unchanged.
   */
  async memberToolLoop<T extends { toolCalls?: unknown }>(
    completion: T,
    query: CortexQuery,
    path: 'processQuery' | 'streamQuery',
    correlationId: string,
    runToolLoop: (completion: T) => Promise<{ content: string; actions: CortexActionResult[] } | undefined>,
  ): Promise<{ content: string; actions: CortexActionResult[] } | undefined> {
    const calls: unknown[] = Array.isArray(completion?.toolCalls) ? completion.toolCalls : [];
    if (calls.length === 0) return runToolLoop(completion);
    const refusals = await this.host.memberToolCallRefusals(calls.map(toolCallName), query);
    if (refusals.size === 0) return runToolLoop(completion);

    const allowed = calls.filter((call) => !refusals.has(toolCallName(call)));
    const refused = calls.filter((call) => refusals.has(toolCallName(call)));
    const blocked: CortexActionResult[] = refused.map((call) => {
      const name = toolCallName(call);
      const refusal = refusals.get(name) as string;
      this.host.logger.warn(`[${path}][${correlationId}] Tool call ${name || '(no tool)'} refused for this member: ${refusal}`);
      return {
        actionType: (name ? name.toUpperCase().replace(/\./g, '_') : 'EXECUTE_TOOL') as CortexActionType,
        status: 'blocked',
        description: `Not run: ${refusal}`,
        error: refusal,
        requiresApproval: false,
      };
    });
    await this.host.logEvent(correlationId, path === 'processQuery' ? 'STEP_7B_TOOL_CALLS_REFUSED' : 'STREAM_TOOL_CALLS_REFUSED', {
      totalToolCalls: calls.length,
      refusedToolCalls: refused.map((call) => ({ tool: toolCallName(call), refusal: refusals.get(toolCallName(call)) })),
    });

    const note = refused.map((call) => `I did not run ${toolCallName(call) || 'a tool call'}: ${refusals.get(toolCallName(call))}`).join('\n');
    const ran = allowed.length > 0 ? await runToolLoop({ ...completion, toolCalls: allowed }) : undefined;
    if (!ran) return { content: note, actions: blocked };
    return { content: ran.content ? `${ran.content}\n\n${note}` : note, actions: [...ran.actions, ...blocked] };
  }

  /**
   * W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (D-71, D-57, D-73, D-104): why the member the chat runs for
   * may not run each of the tools `names` (keyed by tool name), by memberToolRunAuthority with no
   * principal, the rule the plan queue applies to a plan's member (and the Pro Auto monitor to the
   * owner): every module scope of the tool (D-71; a money report's revenue:read, D-57), the OWNER for an
   * owner-only tool and for a contact read no visibility clause bounds (a bridged flow tool runs with no
   * principal), the CRM sub-permission, D-46 for a platform SUPER_ADMIN who is no member, and deny by
   * default for a tool the authority map does not map (a dotted organ or legacy cortex tool, such as
   * cortex.execute_tool, which runs any tool by name): only the business owner runs one. The owner (an
   * OWNER membership, D-116/D-125) with no explicit scope map runs every tool but those refused to everyone
   * (W11A-SEAM-REPAIR: the KEY connector reads included). A call that names no tool, and every
   * call of a requester with no user, is refused (D-104: membership is the single rule; a user with no
   * membership is refused by the rule itself). A read that fails refuses every call (fail closed).
   */
  async memberToolCallRefusals(names: string[], query: CortexQuery): Promise<Map<string, string>> {
    const refusals = new Map<string, string>();
    const named = [...new Set(names)];
    if (named.includes('')) refusals.set('', 'A tool call that names no tool is not run');
    const tools = named.filter((name) => name !== '');
    if (tools.length === 0) return refusals;
    const remaining: string[] = [];
    for (const name of tools) {
      const v1Refusal = v1ToolRefusalReason(name);
      if (v1Refusal) {
        refusals.set(name, v1Refusal);
      } else {
        remaining.push(name);
      }
    }
    if (remaining.length === 0) return refusals;
    if (!query.userId) {
      for (const name of remaining) refusals.set(name, `Not a member of this business: "${name}" runs only for a member of the business (D-104)`);
      return refusals;
    }
    try {
      // Loaded on use, as the plan queue's other callers load it: plan-step-authority imports
      // graph-actions.controller, which imports the flow orchestrator.
      const { memberToolRunAuthority } = await import('../../ai/plan-step-authority');
      for (const name of remaining) {
        const { refusal } = await memberToolRunAuthority(this.host.prisma, query.businessId, query.userId, name);
        if (refusal) refusals.set(name, refusal);
      }
    } catch (err: unknown) {
      const reason = `The member's authority could not be read, so the tool call is not run (failed closed): ${err instanceof Error ? err.message : String(err)}`;
      for (const name of remaining) refusals.set(name, reason);
    }
    return refusals;
  }

  /**
   * The turn's member authority (memberAuthority), read once per turn and shared by the command checks
   * and the reader projections (FU-GENOME-REVENUE-CLASSIFIER review: two reads per turn could disagree).
   * A failed read stays a rejection here: the command checks fail closed on it as before.
   */
  turnAuthority(query: CortexQuery): Promise<CortexMemberAuthority | null> {
    let authority = MEMBER_AUTHORITY.get(query);
    if (!authority) {
      authority = this.host.memberAuthority(query.businessId, query.userId);
      MEMBER_AUTHORITY.set(query, authority);
    }
    return authority;
  }

  /**
   * FU-KEY-GENOME-READS-RESIDUAL round 7 (D-235; MINOR-1 of both reviews): the stream's opening thought. The projected
   * signals and recommendations are what is left of the business's newest and top-ranked rows, so their counts are told
   * only to a revenue reader (as before); anyone else is told no count.
   */
  genomeStreamThought(
    genomeStage: string | undefined,
    genomeContext: Pick<GenomeEnrichedContext, 'signals' | 'recommendations'>,
    readsRevenue: boolean,
  ): string {
    const subject = `Analyzing genome-aware context for ${genomeStage ? `${genomeStage} stage ` : ''}business`;
    if (!readsRevenue) return `${subject}...`;
    return `${subject} — ${genomeContext.signals.length} active signals, ${genomeContext.recommendations.length} recommendations available...`;
  }

  async memberAuthority(businessId: string, userId: string | undefined): Promise<CortexMemberAuthority | null> {
    if (!userId) return null;
    const [user, membership] = await Promise.all([
      this.host.prisma.client.user.findUnique({ where: { id: userId }, select: { role: true } }),
      this.host.prisma.client.membership.findUnique({
        where: { userId_businessId: { userId, businessId } },
        select: { role: true, permissionScopes: true },
      }),
    ]);
    if (user?.role === 'SUPER_ADMIN') {
      return { userId, businessId, role: 'SUPER_ADMIN', superAdmin: true, scopes: {}, member: !!membership };
    }
    if (!membership) return null;
    // TOF-GRAPH-SCOPE-ARRAY review repair (SEC-TGSA-1, COR-TOFGSA-1): ModuleScopeGuard's own reading (memberScopeMap),
    // so a stored JSON array is an explicit map that names no module; it had been read as the role's defaults.
    return { userId, businessId, role: membership.role, superAdmin: false, scopes: memberScopeMap(membership), member: true };
  }

  /**
   * W10-CORTEX-CHAT-SCOPE (W9-KEY-CORTEX-AUDIT residual; review SEC-W9KCA-2, CR-W9KCA-4): the memory
   * fragments a chat turn renders into its system prompt (processQuery and its stream path), read by
   * the rule KeyCortexPromptContextService.buildMemoryContext applies to the same prompt. The episodic
   * stores (AiExecutionLog and CortexActionLog: what someone asked KEY to do, tool answers included)
   * are the requesting member's own (MemoryRetrievalOptions.userId); a requester who is no member of
   * the business reads none (fail closed); and no KEY tool call's record is taken from the
   * business-wide stores (isToolCallRecord: another member's tool answer and typed input). The
   * business-wide stores are otherwise not narrowed. Both calls read every member's episodes before.
   * W11-FLOW-PERCEPTION-SCOPE review (SEC-W11FPS-1/2): nor KEY's own record of a member's turn (what they
   * typed, KEY's answer to them), the legacy action route's action.<status>, or a ledger ACTION_* row under
   * any subject: isPersonalKeyRecord, the rule buildMemoryContext and the /ai flow chat's perception keep.
   *
   * Review SEC-W10CCS-R2: cognition memory (CognitionMemory) is a per-member store, read business-wide
   * by the retrieval service: processQuery writes one row on every turn (recordObservation: what the
   * member typed, verbatim, and KEY's whole answer to them, which can carry P&L figures another member
   * may not see under D-57). A cognition fragment is kept only when its row is the reader's own
   * (readersOwnCognitionMemory, shared with buildMemoryContext since W11-CORTEX-MEMORY-COGNITION); a
   * requester who is no member reads none.
   *
   * Review CR-W10CCS-1: by buildMemoryContext's whole rule, its headroom included: it asks for
   * CHAT_MEMORY_FRAGMENTS + CHAT_MEMORY_HEADROOM and keeps the first CHAT_MEMORY_FRAGMENTS of what it may
   * render, so an active business's recent tool-call records no longer leave the prompt with no memory.
   *
   * W1F-PERCEPTION-MODULE-SCOPE (review SEC-W11FPS-3; D-71/D-146, D-57): the whole rule is now the one helper
   * buildMemoryContext and the /ai flow chat's perception block call (readersOwnPromptMemory), which also keeps a
   * business-wide event only when the requester may read every module it names: a member whose expenses or revenue
   * scope is none no longer reads an owner's expense, a payment or an invoice total here. Its headroom bounds the
   * events that rule leaves out too (they come from the same two stores).
   */
  async readerContextForQuery(
    query: CortexQuery,
    logTag: string,
  ): Promise<import('../memory-class-read-projection').MemoryReaderContext> {
    const reader = await this.host.episodicMemoryReader(query.businessId, query.userId);
    const sight = await readersModuleSight(this.host.prisma, query.businessId, reader, this.host.logger, logTag);
    return { reader, sight };
  }

  async chatMemoryFragments(query: CortexQuery): Promise<MemoryFragment[]> {
    if (!this.host.memoryRetrieval) return [];
    const { reader, sight } = await this.host.readerContextForQuery(query, 'chatMemory');
    const fragments = await this.host.memoryRetrieval.retrieveContext(query.businessId, {
      query: query.text,
      limit: CHAT_MEMORY_FRAGMENTS + CHAT_MEMORY_HEADROOM,
      ...(reader ? { userId: reader } : { includeEpisodic: false }),
      documentExtractions: readsDocumentExtractions(sight, reader),
      readerContext: { reader, sight },
      // MEM-UNIFIED-SEMANTIC-SIGHT (D-257, D-234): the semantic hits of the turn's text pass MEM-SEMANTIC-SIGHT's reader
      // projection before the read's limit.
      semanticSight: readerSearchOptions(this.host.prisma, query.businessId, { reader, sight }, this.host.logger),
    });
    return readersOwnPromptMemory(this.host.prisma, query.businessId, reader, fragments, CHAT_MEMORY_FRAGMENTS, this.host.logger, 'chatMemory', sight);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE: the member whose episodic memory a chat prompt may read, by
   * buildMemoryContext's own predicate (BusinessGuard's userCanAccessBusiness): the requester when
   * they own the business or hold a membership in it, else nobody. No requester, a requester who is
   * no member (a platform SUPER_ADMIN passes BusinessGuard without one), or a check that cannot be
   * made: nobody, so no episodic memory is read.
   */
  async episodicMemoryReader(businessId: string, userId: string | undefined): Promise<string | null> {
    if (!userId) return null;
    try {
      return (await userCanAccessBusiness(this.host.prisma, userId, businessId)) ? userId : null;
    } catch (err: unknown) {
      this.host.logger.warn(
        `[chatMemory][${businessId}] membership check failed, no episodic memory read: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * The STEP_5_CHECK_AUTONOMY evidence of one evaluation. streamQuery logs the
   * same record as STREAM_CHECK_AUTONOMY (V1-02 review repair, SEC-V102-2).
   */
  autonomyEvidence(
    totalCommands: number,
    evaluation: {
      executable: unknown[];
      results: Record<string, AutonomyVerdict | AutonomyCheck>;
      error: string | null;
    },
  ): Record<string, unknown> {
    return {
      totalCommands,
      approvedCommands: evaluation.executable.length,
      outcome:
        evaluation.error === null
          ? 'evaluated'
          : 'authority_check_failed_closed',
      authorityCheckFailed: evaluation.error !== null,
      authorityCheckError: evaluation.error,
      autonomyMap: Object.fromEntries(
        Object.entries(evaluation.results).map(([k, v]) => [k, v.allowed]),
      ),
    };
  }

  /**
   * Settle the commands the autonomy gate kept from the executor, without
   * executing any of them (V1-02 review repair, CR-V102-1 and SEC-V102-2):
   *
   *   - 'approval_required': the executor's own approval flow
   *     (executeWithApproval) records a pending proposal, as execute() does
   *     for an action that needs approval. Nothing runs until a human approves
   *     it. A request that cannot be created is a refusal, never an execution.
   *   - 'denied' and 'failed_closed': refused before execution.
   *
   * Each leaves one actor-attributed ai_execution_logs row through the
   * executor's logExecution, the row execute() writes for its own refusals and
   * approvals (R0-09e). A failed audit write is logged and never changes the
   * answer.
   */
  async settleUnexecutedCommands(
    decisions: Array<ParsedCommandDecision<ConnectorCommand>>,
    correlationId: string,
    path: 'processQuery' | 'streamQuery',
  ): Promise<CortexActionResult[]> {
    const executor = this.host.executorService;
    const settled: CortexActionResult[] = [];
    if (!executor) return settled;

    for (const { command, disposition, reason } of decisions) {
      if (disposition === 'executable') continue;
      const startedAt = new Date();
      let recordId: string = randomUUID();
      let outcome: ConnectorResult;
      let display: CortexActionResult;

      if (disposition === 'approval_required') {
        try {
          const approval = await executor.executeWithApproval(command);
          recordId = approval.id;
          outcome = {
            success: false,
            data: { approvalStatus: approval.status },
            error: 'Approval pending',
            executionTimeMs: 0,
            command,
          };
          display = pendingApprovalCortexAction(command, approval.id);
        } catch (err: unknown) {
          const refusal = `Approval request could not be created; not executed: ${err instanceof Error ? err.message : String(err)}`;
          this.host.logger.error(
            `[${path}][${correlationId}] ${command.module}.${command.action}: ${refusal}`,
          );
          outcome = { success: false, error: refusal, executionTimeMs: 0, command };
          display = blockedCortexAction(command, refusal);
        }
      } else {
        outcome = { success: false, error: reason, executionTimeMs: 0, command };
        display = blockedCortexAction(command, reason);
      }

      try {
        await executor.logExecution({
          id: recordId,
          command,
          result: outcome,
          startedAt,
          finishedAt: new Date(),
          durationMs: 0,
          traceId: correlationId,
          rolledBack: false,
        });
      } catch (err: unknown) {
        this.host.logger.error(
          `[${path}][${correlationId}] Audit of unexecuted ${command.module}.${command.action} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      settled.push(display);
    }

    return settled;
  }

  /**
   * A verdict is usable only when it is an object that states every field the
   * execution decision reads: a boolean `allowed`, a boolean `requiresApproval`
   * and a recognized `tier`. Anything else (nothing returned, a string, a
   * truthy non-boolean, an `allowed` with the approval semantics left out) is
   * not an answer from the authority and must not be read as one: an omitted
   * `requiresApproval` or `tier` is not a statement that no approval is needed.
   */
  isUsableAutonomyVerdict(verdict: unknown): boolean {
    if (typeof verdict !== 'object' || verdict === null) {
      return false;
    }
    const { allowed, requiresApproval, tier } = verdict as Record<
      string,
      unknown
    >;
    return (
      typeof allowed === 'boolean' &&
      typeof requiresApproval === 'boolean' &&
      (tier === 'manual' || tier === 'supervised' || tier === 'full')
    );
  }

  // ── Safety helpers ────────────────────────────────────────

  async runSafetyCheck(
    text: string,
    businessId: string,
    correlationId: string,
  ): Promise<{
    blocked: boolean;
    withholdTools: boolean;
    unavailable: boolean;
    reason?: string;
    decision?: InputSafetyPolicyDecision;
  }> {
    if (!this.host.qualityService) {
      this.host.logger.warn(
        `[runSafetyCheck][${correlationId}] Safety checker unavailable (not configured); withholding tools and parsed commands`,
      );
      await this.host.logEvent(correlationId, 'STEP_1A_SAFETY_UNAVAILABLE', {
        policyVersion: INPUT_SAFETY_POLICY_VERSION,
        reason: 'quality_service_absent',
        action: 'withhold_tools',
        mode: 'enforce',
      });
      return {
        blocked: false,
        withholdTools: true,
        unavailable: true,
        reason: 'Safety checker unavailable; tools and actions withheld.',
      };
    }

    try {
      const safety = await this.host.qualityService.checkSafety({
        text,
        businessId,
      });
      const findings = normalizeSafetyFindings(safety);
      const decision = evaluateInputSafetyPolicy(findings);

      // P161 R2 (correctness review 2): the step log below carries no businessId, so the event
      // service refuses it; this structured line is the record that always lands, detect mode
      // included. Classes and action only: never the query text.
      this.host.logger.log(
        `[runSafetyCheck][${correlationId}] STEP_1A_SAFETY_DECISION policyVersion=${decision.policyVersion} ` +
          `action=${decision.action} mode=${decision.mode} classes=${decision.findingClasses.join(',') || 'none'}`,
      );
      await this.host.logEvent(correlationId, 'STEP_1A_SAFETY_DECISION', {
        policyVersion: decision.policyVersion,
        findingClasses: decision.findingClasses,
        action: decision.action,
        mode: decision.mode,
        ...(decision.reason ? { reason: decision.reason } : {}),
      });

      if (decision.action === 'block' && decision.mode === 'enforce') {
        const blockReason = decision.reason ?? safety.reason;
        this.host.logger.warn(
          `[processQuery][${correlationId}] Safety blocked query: ${blockReason}`,
        );
        await this.host.logEvent(correlationId, 'STEP_1A_SAFETY_BLOCKED', {
          policyVersion: decision.policyVersion,
          findingClasses: decision.findingClasses,
          reason: blockReason,
          severity: safety.severity,
        });
        return {
          blocked: true,
          withholdTools: true,
          unavailable: false,
          reason: blockReason,
          decision,
        };
      }

      if (decision.action === 'withhold_tools' && decision.mode === 'enforce') {
        return {
          blocked: false,
          withholdTools: true,
          unavailable: false,
          reason: decision.reason,
          decision,
        };
      }

      return {
        blocked: false,
        withholdTools: false,
        unavailable: false,
        reason: decision.reason,
        decision,
      };
    } catch (err: any) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.host.logger.warn(
        `[processQuery][${correlationId}] Safety check failed: ${errorMessage}`,
      );
      await this.host.logEvent(correlationId, 'STEP_1A_SAFETY_UNAVAILABLE', {
        policyVersion: INPUT_SAFETY_POLICY_VERSION,
        reason: 'safety_check_threw',
        error: errorMessage,
        action: 'withhold_tools',
        mode: 'enforce',
      });
      return {
        blocked: false,
        withholdTools: true,
        unavailable: true,
        reason: 'Safety checker failed; tools and actions withheld.',
      };
    }
  }

  buildBlockedMessage(reason?: string): string {
    return `I'm unable to process that request. ${reason ?? 'It was blocked by our safety system.'}`;
  }

  buildBlockedResponse(
    correlationId: string,
    reason?: string,
  ): CortexResponse {
    return {
      message: {
        id: this.host.sessionService.generateId(),
        role: 'assistant',
        content: this.host.buildBlockedMessage(reason),
        timestamp: new Date(),
        metadata: { correlationId, safetyBlocked: true },
      },
      actions: [],
      contextUsed: undefined,
      suggestions: [],
      followUpQuestions: [],
      confidence: 0,
    } as CortexResponse;
  }

  detectGoalIntent(text: string): { title: string; description?: string } | null {
    const lower = text.toLowerCase();
    const goalPatterns = [
      /(?:set|create|add|define)\s+(?:a\s+)?goal\s+(?:to|for)?\s*(.+)/i,
      /(?:my\s+)?goal\s+(?:is\s+)?(?:to\s+)?(.+)/i,
      /(?:make\s+a\s+plan\s+(?:to|for)\s+)(.+)/i,
      /(?:plan\s+(?:to|for)\s+)(.+)/i,
      /(?:objective|target|aim)\s+(?:is\s+)?(?:to\s+)?(.+)/i,
    ];

    for (const pattern of goalPatterns) {
      const match = lower.match(pattern);
      if (match?.[1]?.trim()) {
        const title = match[1].trim().replace(/[.!?]$/, '');
        return { title: title.charAt(0).toUpperCase() + title.slice(1), description: text };
      }
    }

    if (lower.includes('goal') && lower.length < 200) {
      return { title: text, description: text };
    }

    return null;
  }

  buildGoalResponse(
    query: CortexQuery,
    session: CortexSession,
    goal: any,
    plan: any,
    correlationId: string,
    latencyMs: number,
  ): CortexResponse {
    const message: CortexMessage = {
      id: this.host.sessionService.generateId(),
      role: 'assistant',
      content: `I created the goal "${goal.title}" and built a ${plan.steps.length}-step plan. I'll start working on it for you.`,
      timestamp: new Date(),
      metadata: {
        goalId: goal.id,
        planId: plan.id,
        latencyMs,
      } as any,
    };

    return {
      message,
      actions: plan.steps.map((step: any, index: number) => ({
        actionType: `${step.module ?? 'general'}.${step.action}`.toUpperCase().replace(/\s+/g, '_') as CortexActionType,
        status: step.status ?? 'pending',
        description: step.description ?? `Step ${index + 1}: ${step.action}`,
      })),
      contextUsed: undefined,
      suggestions: ['Show me the plan details', 'Track goal progress'],
      followUpQuestions: ['Show me the plan details', 'Track goal progress'],
      confidence: 0.95,
    } as CortexResponse;
  }

  formatMemoryContextBlock(fragments: MemoryFragment[]): string {
    const lines = ['=== RELEVANT MEMORY ==='];
    for (const f of fragments.slice(0, 10)) {
      const header = `[${f.sourceType}] ${f.title ?? 'Memory'}`;
      lines.push(`${header}: ${f.content ?? ''}`.trim());
    }
    return lines.join('\n');
  }

  calculateConfidence(
    content: string,
    context: CortexContextSnapshot,
  ): number {
    let score = 0.7;

    if (content.includes('$') || content.includes('%')) score += 0.1;
    if (context.genomeStage && content.toLowerCase().includes(context.genomeStage.toLowerCase()))
      score += 0.05;
    if (content.length > 200) score += 0.05;

    if (content.length < 50) score -= 0.2;
    if (/I don't have|I cannot|I'm not sure/i.test(content)) score -= 0.15;

    return Math.round(Math.min(Math.max(score, 0), 1) * 100) / 100;
  }

  getCalmModeDetailLevel(
    session: { preferredDetail?: string; persona?: string },
  ): string {
    const preference = session.preferredDetail ?? 'auto';

    if (preference === 'simple' || preference === 'beginner') return 'simple';
    if (preference === 'detailed' || preference === 'intermediate')
      return 'detailed';
    if (preference === 'expert' || preference === 'advanced') return 'expert';

    const persona = session.persona ?? 'jarvis';
    if (persona === 'jarvis') return 'detailed';
    if (persona === 'executive') return 'simple';
    if (persona === 'analyst') return 'expert';

    return 'detailed';
  }

  generateCorrelationId(): string {
    return `corr_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
