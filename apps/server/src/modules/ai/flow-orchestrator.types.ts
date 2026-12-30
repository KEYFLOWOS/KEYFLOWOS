import {
  BadRequestException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { logNonFatalError } from '../../core/observability/non-fatal-error';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { RetryableConflictException } from '../../core/utils/retryable-conflict';
import {
  OPERATOR_INVOICE_CONTACT_SELECT,
  OPERATOR_QUOTE_CONTACT_SELECT,
} from '../commerce/commerce.service';
import { DocumentHostUnavailableError } from '../contracts/contract-clause.service';
import { canonicalJson } from '../key-autonomy/action-boundary/action-envelope';
import type { ActionContext } from '../key-autonomy/action-boundary/key-action-boundary.service';
import {
  NO_MODULE_SIGHT,
  moduleSightOf,
  promptMemoryReader,
  readersModuleSight,
  readsDocumentExtractions,
  type ModuleSight,
} from '../key-cortex/key-cortex-prompt-context.service';
import {
  HOLDER_ONLY_TOOLS,
  type JobRoleEnvelope,
  type JobRolePolicyService,
} from '../structure/job-role-policy.service';
import type { GovernanceDecision } from './ai-oversight.service';
import { DocumentExtractionFailedError } from './document-intelligence.service';
import { getToolByName, isReadOnlyTool, type RiskLevel } from './flow-tool-registry';
import { stripKeyHubRoutingHints } from './key-hub-provider-hints';
import type { KeyToolSight } from './key-tool-sight';
import type { GatewayMessage } from './model-gateway.service';
import type { BusinessRole } from './role-engine.service';
import { aiMemoryRowVisibleTo } from './semantic-memory-sight';
import {
  UNTRUSTED_ATTACHMENT_FILE_MAX_CHARS,
  UNTRUSTED_MAX_CHARS,
  containsUntrustedBlock,
  withUntrustedContentRule,
} from './untrusted-content';

export type KeyDispatchAction = ActionContext & {
  onBehalfOfUserId?: string | null;
  staffBridge?: boolean;
  toolSight?: KeyToolSight;
};

export interface FlowAttachment {
  type: 'image' | 'document' | 'audio' | 'spreadsheet';
  url: string;
  name?: string;
  mimeType?: string;
  objectPath?: string;
}

export interface FlowMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachmentContext?: string;
  attachments?: FlowAttachment[];
  toolCalls?: FlowToolCall[];
  toolResults?: FlowToolResult[];
  pendingConfirmations?: PendingConfirmation[];
  requiresConfirmation?: boolean;
  failed?: boolean;
  timestamp?: Date;
}

export interface FlowToolCall {
  id: string;
  name: string;
  arguments: Record<string, any>;
  riskLevel: RiskLevel;
  description?: string;
}

export interface FlowToolResult {
  toolCallId: string;
  name: string;
  result: any;
  changedEntities: string[];
  followOnSuggestions: string[];
  family: string;
  riskTier: number;
  success: boolean;
  error?: string;
  notCleared?: { actionId: string | null; disposition: string; code: string };
  notExecuted?: true;
}

export function parseToolArguments(
  raw: string | null | undefined,
): { ok: true; args: Record<string, unknown> } | { ok: false } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, args: {} };
  if (typeof raw !== 'string') return { ok: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, args: parsed as Record<string, unknown> };
    }
  } catch (__nfErr) {
    logNonFatalError('flow-orchestrator.service', __nfErr);
  }
  return { ok: false };
}

export function toolArgumentsRefusal(toolName: string): string {
  return `not run: the arguments for ${toolName} were not valid JSON`;
}

export function fillToolResultSlots(
  slots: Array<FlowToolResult | null>,
  executed: FlowToolResult[],
): FlowToolResult[] {
  const queue = [...executed];
  const results = slots
    .map((slot) => slot ?? queue.shift() ?? null)
    .filter((r): r is FlowToolResult => r !== null);
  return [...results, ...queue];
}

function formatToolCallError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err === null || err === undefined) return 'unknown error';
  if (typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  try {
    return String(err);
  } catch (__nfErr) {
    logNonFatalError('flow-orchestrator.service', __nfErr);
    return 'unknown error';
  }
}

export async function runToolCallsWithReadParallelism<
  T extends { tc: Pick<FlowToolCall, 'id' | 'name'> },
>(
  calls: readonly T[],
  run: (item: T) => Promise<FlowToolResult>,
  isReadOnly: (toolName: string) => boolean = isReadOnlyTool,
): Promise<FlowToolResult[]> {
  const results: FlowToolResult[] = [];
  const runSafe = async (item: T): Promise<FlowToolResult> => {
    try {
      return await run(item);
    } catch (err: unknown) {
      const tool = getToolByName(item.tc.name);
      return {
        toolCallId: item.tc.id,
        name: item.tc.name,
        result: null,
        changedEntities: [],
        followOnSuggestions: [],
        family: tool?.family ?? 'crud',
        riskTier: tool?.riskTier ?? 1,
        success: false,
        error: formatToolCallError(err),
      };
    }
  };

  let readBatch: T[] = [];
  const flushReads = async (): Promise<void> => {
    if (readBatch.length === 0) return;
    const batch = readBatch;
    readBatch = [];
    const batchResults = await Promise.all(batch.map(runSafe));
    results.push(...batchResults);
  };

  for (const item of calls) {
    if (isReadOnly(item.tc.name)) {
      readBatch.push(item);
    } else {
      await flushReads();
      results.push(await runSafe(item));
    }
  }
  await flushReads();

  return results;
}

export const TOOL_HTTP_EXCEPTIONS = new WeakMap<FlowToolResult, HttpException>();

export const TOOL_EFFECT_NOT_APPLIED = new WeakSet<FlowToolResult>();

export function hasEffectNotApplied(err: unknown): boolean {
  let cur: unknown = err;
  const seen = new Set<unknown>();
  for (let depth = 0; depth <= 5 && cur !== null && cur !== undefined; depth += 1) {
    if (typeof cur !== 'object' || seen.has(cur)) break;
    seen.add(cur);
    if (cur instanceof RetryableConflictException) return true;
    if ((cur as { effectNotApplied?: unknown }).effectNotApplied === true) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

export function keyToolOutage(e: unknown): ServiceUnavailableException | null {
  if (!(e instanceof BadRequestException)) return null;
  if (!(e.cause instanceof DocumentHostUnavailableError || e.cause instanceof DocumentExtractionFailedError)) {
    return null;
  }
  return Object.assign(new ServiceUnavailableException(e.message, { cause: e }), {
    effectNotApplied: true,
  });
}

export interface PendingConfirmation {
  toolCallId: string;
  name: string;
  arguments: Record<string, any>;
  description: string;
  riskLevel: RiskLevel;
  confirmationId?: string;
}

export interface GovernedToolCall {
  tc: FlowToolCall;
  decision: GovernanceDecision;
  action?: KeyDispatchAction;
  confirmationId?: string;
  proposalId?: string;
}

export type OnboardingCardType =
  | 'welcome'
  | 'genesis-idea'
  | 'genesis-questions'
  | 'readiness-dashboard'
  | 'template-picker'
  | 'genome-check'
  | 'completion-gate'
  | 'profile-identity'
  | 'operating-model'
  | 'brand-goals'
  | 'financials'
  | 'ownership-legal'
  | 'operations'
  | 'market-strategy'
  | 'payments-storefront-contacts'
  | 'risk-compliance-roadmap';

export interface OnboardingCard {
  type: OnboardingCardType;
  title?: string;
  step?: string;
  data?: Record<string, any>;
}

export interface FlowResponse {
  reply: string;
  toolCalls?: FlowToolCall[];
  toolResults?: FlowToolResult[];
  pendingConfirmations?: PendingConfirmation[];
  requiresConfirmation?: boolean;
  sessionId?: string;
  card?: OnboardingCard;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    creditsUsed: number;
  };
}

export interface FlowStreamChunk {
  type:
    | 'content_delta'
    | 'tool_calls'
    | 'tool_results'
    | 'confirmation_required'
    | 'usage'
    | 'done'
    | 'error'
    | 'card'
    | 'triage'
    | 'thinking';
  content?: string;
  toolCalls?: FlowToolCall[];
  toolResults?: FlowToolResult[];
  pendingConfirmations?: PendingConfirmation[];
  card?: OnboardingCard;
  triage?: { tier: string; score: number; arousal: number; reason: string };
  thinking?: { label: string; step: number; of: number };
  sessionId?: string;
  variantKey?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    creditsUsed: number;
  };
  error?: string;
}

export interface FlowPageContext {
  surface?: string;
  route?: string;
  focusedItem?: {
    type?: string;
    id?: string;
    label?: string;
    summary?: string;
  };
  recent?: Array<{ label: string; href?: string; at?: string }>;
  notes?: Array<{ title?: string; body: string }>;
  hints?: string[];
}

export interface FlowServerContext {
  jobRoleEnvelope: JobRoleEnvelope;
  positionHolderUserId?: string | null;
}

export async function turnMemorySight(
  self: {
    prisma: PrismaService;
    logger: Pick<Logger, 'warn'>;
    getJobRolePolicy(): Pick<JobRolePolicyService, 'isIssued' | 'perceptionOf'>;
  },
  businessId: string,
  userId?: string,
  server?: FlowServerContext,
  logTag = 'perception',
): Promise<{ reader: string | null; sight: ModuleSight }> {
  let candidate: string | undefined = userId;
  let positionModules: readonly string[] | undefined;
  if (!userId && server) {
    const perception = (() => {
      try {
        const policy = self.getJobRolePolicy();
        return policy.isIssued(server.jobRoleEnvelope) ? policy.perceptionOf(server.jobRoleEnvelope) : null;
      } catch (__nfErr) {
        logNonFatalError('flow-orchestrator.service', __nfErr);
        return null;
      }
    })();
    candidate = perception?.readerUserId ?? undefined;
    positionModules = perception?.modules ?? [];
  }
  const reader = await promptMemoryReader(self.prisma, businessId, candidate, self.logger, logTag);
  const sight: ModuleSight =
    positionModules === undefined
      ? await readersModuleSight(self.prisma, businessId, reader, self.logger, logTag)
      : candidate && reader !== candidate
        ? NO_MODULE_SIGHT
        : moduleSightOf(positionModules);
  return { reader, sight };
}

export function readsEveryPattern(reader: string | null, sight: ModuleSight): boolean {
  return reader !== null && readsDocumentExtractions(sight, reader) && sight('expenses');
}

export async function turnMemoryContextOptions(
  self: Parameters<typeof turnMemorySight>[0],
  businessId: string,
  userId?: string,
  server?: FlowServerContext,
): Promise<{
  patternVisible: (row: { category: string; key: string; value: string }) => boolean;
  readerContext: { reader: string | null; sight: ModuleSight };
}> {
  if (!userId && !server) {
    return {
      patternVisible: () => false,
      readerContext: { reader: null, sight: NO_MODULE_SIGHT },
    };
  }
  try {
    const who = await turnMemorySight(self, businessId, userId, server, 'memoryPatterns');
    return {
      patternVisible: (row) => aiMemoryRowVisibleTo(row, who),
      readerContext: who,
    };
  } catch (err: unknown) {
    self.logger.warn(
      `[memoryPatterns][${businessId}] reader sight unresolved, no pattern served: ${err instanceof Error ? err.message : String(err)}`,
    );
    return {
      patternVisible: () => false,
      readerContext: { reader: null, sight: NO_MODULE_SIGHT },
    };
  }
}

export function chatToolAction(
  base: KeyDispatchAction,
  toolName: string,
  server?: FlowServerContext,
): KeyDispatchAction {
  const holder = server?.positionHolderUserId;
  if (!holder || base.principalUserId || !HOLDER_ONLY_TOOLS.includes(toolName)) return base;
  return { ...base, onBehalfOfUserId: holder };
}

export const FLOW_CONFIRMATION_ID_PREFIX = 'flowc_';
export const FLOW_CONFIRMATION_KEY_PREFIX = 'flow-confirm:';
export const FLOW_CONFIRMATION_TTL_MS = 24 * 60 * 60 * 1000;
export const UNBOUND_CONFIRMATION_REPLY =
  'This action was not executed. It has to be confirmed with the confirmation issued for it; a tool name and arguments sent back by the client are not a confirmation. Please ask again.';

export interface FlowBoundConfirmation {
  kind: 'flow_confirmation';
  toolName: string;
  argsJson: string;
  toolCallId: string;
  requestedBy: string;
  crew: BusinessRole[];
  role: BusinessRole | null;
  surface: 'CHAT' | 'CHAT_STREAM';
  sessionId: string | null;
  issuedAt: string;
  expiresAt: string;
}

export function isFlowConfirmationId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.startsWith(FLOW_CONFIRMATION_ID_PREFIX) &&
    id.length > FLOW_CONFIRMATION_ID_PREFIX.length
  );
}

export function flowConfirmationKey(confirmationId: string): string {
  return `${FLOW_CONFIRMATION_KEY_PREFIX}${confirmationId}`;
}

export function flowConfirmationHash(businessId: string, bound: FlowBoundConfirmation): string {
  return createHash('sha256').update(canonicalJson({ v: 1, businessId, bound })).digest('hex');
}

export function readFlowBoundConfirmation(
  value: unknown,
): { bound: FlowBoundConfirmation; args: Record<string, unknown> } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const isText = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
  if (v.kind !== 'flow_confirmation') return null;
  if (
    !isText(v.toolName) ||
    typeof v.toolCallId !== 'string' ||
    !isText(v.requestedBy) ||
    !isText(v.issuedAt) ||
    !isText(v.expiresAt)
  ) {
    return null;
  }
  if (!isText(v.argsJson)) return null;
  if (!Array.isArray(v.crew) || !v.crew.every((r) => typeof r === 'string')) return null;
  if (v.surface !== 'CHAT' && v.surface !== 'CHAT_STREAM') return null;
  if (v.role !== null && typeof v.role !== 'string') return null;
  if (v.sessionId !== null && typeof v.sessionId !== 'string') return null;
  let args: unknown;
  try {
    args = JSON.parse(v.argsJson);
  } catch (__nfErr) {
    logNonFatalError('flow-orchestrator.service', __nfErr);
    return null;
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  return { bound: v as unknown as FlowBoundConfirmation, args: args as Record<string, unknown> };
}

export const MEMBER_CHAT_SURFACES: ReadonlySet<string> = new Set([
  'CHAT',
  'CHAT_STREAM',
  'CHAT_CONFIRM',
]);

export function memberRevenueGateMember(action?: KeyDispatchAction): string | null {
  if (!action) return null;
  if (MEMBER_CHAT_SURFACES.has(action.surface) || action.surface === 'PLAN_HTTP') {
    return action.principalUserId || null;
  }
  if (action.surface === 'CORTEX_BRIDGE') return action.onBehalfOfUserId || null;
  return null;
}

export const PRE_DISPATCH_HELD_SURFACES: ReadonlySet<string> = new Set([
  'PLAN_QUEUE',
  'PROPOSAL',
  'PRO_AUTO_MONITOR',
]);

export const NO_MEMBER_SURFACES: ReadonlySet<string> = new Set([
  'INBOUND_CONVERSATION',
  'PHONE_STREAM',
  'UNDECLARED',
]);

export function memberlessKeyTurn(action?: KeyDispatchAction): boolean {
  if (!action) return true;
  if (PRE_DISPATCH_HELD_SURFACES.has(action.surface)) return false;
  if (NO_MEMBER_SURFACES.has(action.surface)) return true;
  if (action.staffBridge) return false;
  return !(action.principalUserId || action.onBehalfOfUserId);
}

export function withoutClientEnvelope(ctx: FlowPageContext | undefined): FlowPageContext | undefined {
  if (!ctx || typeof ctx !== 'object') return ctx;
  if (!('jobRoleEnvelope' in ctx)) return ctx;
  const rest: Record<string, unknown> = { ...ctx };
  delete rest.jobRoleEnvelope;
  return rest as FlowPageContext;
}

export function formatPageContextSection(ctx?: FlowPageContext): string {
  if (!ctx) return '';
  const lines: string[] = ['', '## Where the operator is right now'];
  if (ctx.surface) lines.push(`Active surface: ${ctx.surface}`);
  if (ctx.route) lines.push(`Route: ${ctx.route}`);
  if (ctx.focusedItem) {
    const fi = ctx.focusedItem;
    lines.push(
      `Focused item: ${fi.type ?? 'item'}${fi.id ? ` #${fi.id}` : ''}${fi.label ? ` — ${fi.label}` : ''}`,
    );
    if (fi.summary) lines.push(`Focused summary: ${fi.summary}`);
  }
  if (ctx.recent?.length) {
    lines.push('Recent items:');
    for (const r of ctx.recent.slice(0, 8)) {
      lines.push(`- ${r.label}${r.href ? ` (${r.href})` : ''}`);
    }
  }
  if (ctx.notes?.length) {
    lines.push('Open Keyflow notes:');
    for (const n of ctx.notes.slice(0, 5)) {
      const head = n.title ? `${n.title}: ` : '';
      lines.push(`- ${head}${n.body.slice(0, 200)}`);
    }
  }
  const cleanHints = stripKeyHubRoutingHints(ctx.hints);
  if (cleanHints.length) {
    lines.push('Operator hints:');
    for (const h of cleanHints.slice(0, 6)) lines.push(`- ${h}`);
  }
  return '\n' + lines.join('\n');
}

export const PERCEPTION_DEADLINE_MS = 1_200;

export function currentDateForPrompt(now: Date = new Date()): string {
  return `${now.toISOString().slice(0, 13)}:00Z`;
}

export function withUntrustedContentRuleWhereFenced(messages: GatewayMessage[]): GatewayMessage[] {
  const system = messages[0];
  if (system?.role !== 'system' || typeof system.content !== 'string') return messages;
  if (!messages.some((m) => typeof m.content === 'string' && containsUntrustedBlock(m.content))) {
    return messages;
  }
  messages[0] = { ...system, content: withUntrustedContentRule(system.content) };
  return messages;
}

export function attachmentTruncationNotice(
  truncatedPositions: readonly number[],
  turnCapReached: boolean,
): string {
  const lines = truncatedPositions.map(
    (n) =>
      `Only the first ${UNTRUSTED_ATTACHMENT_FILE_MAX_CHARS.toLocaleString('en-US')} characters of attachment ${n} were read.`,
  );
  if (turnCapReached) {
    lines.push(
      `Only the first ${UNTRUSTED_MAX_CHARS.attachment.toLocaleString('en-US')} characters of this message's attachments were read.`,
    );
  }
  return lines.length ? `_${lines.join(' ')}_` : '';
}

export const ATTACHMENT_LABEL_MAX_CHARS = 200;

export function attachmentLabel(value: unknown): string {
  const text = String(value ?? '').replace(/\p{Cc}/gu, ' ');
  const cps = Array.from(text);
  return cps.length > ATTACHMENT_LABEL_MAX_CHARS
    ? `${cps.slice(0, ATTACHMENT_LABEL_MAX_CHARS).join('')}…`
    : text;
}

export function ownRelations<T extends object, K extends keyof T & string>(
  businessId: string,
  row: T,
  relations: readonly K[],
): Omit<T, K> & { [P in K]: T[P] | null } {
  const out = { ...row } as unknown as Record<string, unknown>;
  for (const key of relations) {
    const related = out[key];
    if (
      related &&
      typeof related === 'object' &&
      'businessId' in related &&
      (related as { businessId: unknown }).businessId !== businessId
    ) {
      out[key] = null;
    }
  }
  return out as Omit<T, K> & { [P in K]: T[P] | null };
}

const KEY_INVOICE_CONTACT_KEYS: readonly string[] = [
  'id',
  'businessId',
  ...Object.keys(OPERATOR_INVOICE_CONTACT_SELECT),
];
const KEY_QUOTE_CONTACT_KEYS: readonly string[] = [
  'id',
  'businessId',
  ...Object.keys(OPERATOR_QUOTE_CONTACT_SELECT),
];

function withWriteContact(
  businessId: string,
  row: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const contact = row.contact as Record<string, unknown> | null | undefined;
  if (!contact) return row;
  if ('businessId' in contact && contact.businessId !== businessId) return { ...row, contact: null };
  return { ...row, contact: Object.fromEntries(keys.map((key) => [key, contact[key]])) };
}

export function toKeyInvoiceResult(businessId: string, invoice: object): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(invoice).filter(([key]) => key !== 'booking'));
  return withWriteContact(businessId, rest, KEY_INVOICE_CONTACT_KEYS);
}

export function toKeyQuoteResult(businessId: string, quote: object): Record<string, unknown> {
  return withWriteContact(businessId, { ...quote }, KEY_QUOTE_CONTACT_KEYS);
}

export type KeyBookingLinks = Partial<Record<'contact' | 'service' | 'staff', string | null>>;
export const KEY_BOOKING_LINKS = ['contact', 'service', 'staff'] as const;

export function toKeyBookingResult(booking: object, links: KeyBookingLinks): Record<string, unknown> {
  const out: Record<string, unknown> = { ...booking };
  for (const key of KEY_BOOKING_LINKS) {
    const related = out[key] as { id?: unknown } | null | undefined;
    if (related != null && (links[key] == null || related.id !== links[key])) out[key] = null;
  }
  return out;
}

export function contactDisplayName(
  c:
    | {
        displayName?: string | null;
        firstName?: string | null;
        lastName?: string | null;
        email?: string | null;
      }
    | null
    | undefined,
): string {
  if (!c) return 'Unknown';
  const explicit = c.displayName?.trim();
  if (explicit) return explicit;
  const composed = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
  if (composed) return composed;
  return c.email?.trim() || 'Unknown';
}

export type DispatcherTenantModel =
  | 'contentRequest'
  | 'evidence'
  | 'approvalRequest'
  | 'bookingWaitlistEntry'
  | 'service'
  | 'staffMember'
  | 'procurementRequest';

export const MONITOR_MEMBER_VIEW_WITHHELD: Readonly<Record<string, string>> = Object.freeze({
  withheld: "Run for the business owner (D-93): the owner's view is not kept where every member reads it",
});
