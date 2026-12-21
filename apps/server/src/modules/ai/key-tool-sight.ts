/**
 * KEY-TOOL-DOMAIN-HIDE (RND-I-KEY-SURFACE packet 1; D-152, D-150, D-263, D-329, D-388, D-392): one answer per
 * business, read by every KEY tool menu, every bottom executor and every proposal and plan-step writer.
 *
 * WHAT IT ANSWERS. For each hidden module of `packages/shared/src/v1-modules.ts`, `off`, `read` or `full`
 * (`v1ModuleSight`), from the business's own records (the legacy list, NAV-B-LEGACY-SERVER's
 * `LegacyModulesService`) and its own settings (`Business.metaData`, read through `readBusinessSettings`). A tool
 * is then judged by `v1ToolSightRefusal`: its module's sight, and the registry's `effectClass` for `read`. No module
 * key and no business is named in code.
 *
 * WHERE IT IS READ (each passes the sight it was given, or resolves one; nothing defaults to allow):
 *   - menus: the Flow menu (`FlowOrchestratorService.selectToolsForRequest`), the KEY cortex menu
 *     (`KeyCortexToolRegistryService.buildGatewayDefinitions`, FLOW tool names; dotted organ tools are
 *     KEY-CORTEX-TOOL-SIGHT's), the planner prompt (`IntentParserService`);
 *   - executors: `FlowOrchestratorService.executeToolAction`, `KeyCortexToolRegistryService.execute`, and the KEY
 *     action boundary's `prepare` and `admit`;
 *   - writers: `KeyActionProposalService.create`, the boundary's proposal (`prepare`), the plan-step writers
 *     (`PlannerService`, `FeedbackLoopService`, `JourneyOrchestratorService`, `KeyCortexPlannerService`,
 *     `MorningBriefingService.generateBriefing`, `WorkflowTemplateService.instantiateWorkflow`), the legacy approval
 *     item (`AiOversightService.createApprovalItem`) and the plan executor's step check. The writer set is not this
 *     list: it is the K7 census (`key-tool-sight-writers-census.spec.ts`), read from the code and the Prisma schema.
 *
 * COST AND FRESHNESS (RND-I-KEY-SURFACE I-6). A turn resolves the sight once and passes it down
 * (`KeyDispatchAction.toolSight`). The answer can shrink as well as grow (a delete takes a business off a module's
 * list; the owner turns the Advanced CRM switch off), and a stale answer that has shrunk would offer hidden writes,
 * so:
 *   - the business settings (one row) are read on every resolution, never cached;
 *   - the legacy list alone is cached, per server instance and per database client, for `LEGACY_LIST_TTL_MS`;
 *     `invalidateKeyToolSight` drops it, and KEY calls it after any write tool of a hidden module runs. Another
 *     server instance, or a delete made through a REST route, can see the old list for up to that TTL; that is the
 *     stated bound;
 *   - a read that fails or times out gives the fail-closed answer (no legacy modules and every switch off), the caller
 *     carries on (a turn is not aborted), and a failed read is never cached.
 */
import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { v1ModuleSight, type V1HiddenModule, type V1ModuleSightLevel } from '@keyflow/shared';
import { readBusinessSettings } from '../../core/prisma/business-meta';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { LegacyModulesService } from '../../core/identity/legacy-modules.service';
import {
  v1HiddenModuleForTool,
  v1ToolArgumentRefusalReason,
  v1ToolNeedsSight,
  v1ToolRefusalReason,
  v1ToolRefusalReasonForInvocation,
  v1ToolSightRefusal,
} from './v1-tool-allowlist';

/** How long one server instance keeps a business's legacy list (I-6: the bound on a stale answer). */
export const LEGACY_LIST_TTL_MS = 30_000;

/**
 * Maximum age of a carried `KeyToolSight` (e.g. held across a phone call or long-lived session)
 * before callers must re-resolve it (FU-KTDH-PHONE-SIGHT-AGE; matches the I-6 staleness bound).
 */
export const CARRIED_SIGHT_MAX_AGE_MS = LEGACY_LIST_TTL_MS;

/** One business's answer: which hidden modules it sees, and how much. */
export interface KeyToolSight {
  readonly businessId: string;
  /** The hidden-module keys the business has rows in, as read (empty when the read failed). */
  readonly legacyKeys: ReadonlySet<string>;
  /** The business's own settings (`readBusinessSettings`; the defaults, every switch off, when the read failed). */
  readonly settings: Readonly<Record<string, unknown>>;
  /** True when a read failed and this is the fail-closed answer. */
  readonly failedClosed: boolean;
  /** Epoch ms when this sight was resolved, used to bound carried sight age (FU-KTDH-PHONE-SIGHT-AGE). */
  readonly resolvedAt?: number;
  /** `off`, `read` or `full` for one hidden module. */
  moduleSight(module: V1HiddenModule): V1ModuleSightLevel;
  /** Why `toolName` (with `args`) is not available to this business, or null. */
  refusal(toolName: string, args?: unknown): string | null;
  /** Whether `toolName` may be offered on a menu. */
  offered(toolName: string): boolean;
  /** `refusal` over every tool name a proposal-shaped invocation carries (nested wrappers included). */
  invocationRefusal(toolOrActionName: string | null | undefined, payload?: unknown): string | null;
}

/** Builds the answer from what was read. Exported for tests and for callers that already hold the parts. */
export function keyToolSightFrom(
  businessId: string,
  legacyKeys: Iterable<string>,
  settings: Readonly<Record<string, unknown>> | null | undefined,
  failedClosed = false,
  resolvedAt?: number,
): KeyToolSight {
  const keys: ReadonlySet<string> = new Set(legacyKeys);
  const settingsRead: Readonly<Record<string, unknown>> = Object.freeze({ ...(settings ?? {}) });
  return keyToolSightOf(
    businessId,
    (module) => v1ModuleSight(module, { legacyKeys: keys, settings: settingsRead }),
    { legacyKeys: keys, settings: settingsRead, failedClosed, resolvedAt },
  );
}

/**
 * An answer from a per-module level function. `keyToolSightFrom` builds the real one from the business's records and
 * settings; a unit spec that tests a hidden module's handler (not the sight) builds one that sees the module.
 */
export function keyToolSightOf(
  businessId: string,
  moduleSight: (module: V1HiddenModule) => V1ModuleSightLevel,
  read: {
    legacyKeys?: ReadonlySet<string>;
    settings?: Readonly<Record<string, unknown>>;
    failedClosed?: boolean;
    resolvedAt?: number;
  } = {},
): KeyToolSight {
  const refusal = (toolName: string, args?: unknown): string | null => v1ToolSightRefusal(toolName, moduleSight, args);
  return Object.freeze({
    businessId,
    legacyKeys: read.legacyKeys ?? new Set<string>(),
    settings: read.settings ?? Object.freeze({}),
    failedClosed: read.failedClosed ?? false,
    resolvedAt: read.resolvedAt ?? now(),
    moduleSight,
    refusal,
    offered: (toolName: string) => refusal(toolName) === null,
    invocationRefusal: (toolOrActionName: string | null | undefined, payload?: unknown) =>
      v1ToolRefusalReasonForInvocation(toolOrActionName, payload, undefined, undefined, (name, args) => refusal(name, args)),
  });
}

/** The answer when nothing could be read: no legacy modules, every switch off. */
export function failClosedKeyToolSight(businessId: string): KeyToolSight {
  return keyToolSightFrom(businessId, [], readBusinessSettings(undefined) as unknown as Record<string, unknown>, true);
}

interface CachedLegacyList {
  readonly keys: readonly string[];
  readonly readAt: number;
}

/** Per database client (one per server instance in production; one per test double in tests). */
const legacyListCaches = new WeakMap<object, Map<string, CachedLegacyList>>();
/** When each business's cached list was last invalidated (entries read before it are not used). */
const invalidatedAt = new Map<string, number>();
const MAX_CACHED_BUSINESSES = 5_000;

function now(): number {
  return Date.now();
}

/** Drops a business's cached legacy list on this server instance (after a write that can change it). */
export function invalidateKeyToolSight(businessId: string): void {
  if (typeof businessId !== 'string' || !businessId) return;
  const at = now();
  invalidatedAt.set(businessId, at);
  if (invalidatedAt.size > MAX_CACHED_BUSINESSES) {
    for (const [id, when] of invalidatedAt) {
      if (at - when > LEGACY_LIST_TTL_MS) invalidatedAt.delete(id);
    }
  }
}

function cacheFor(prisma: object): Map<string, CachedLegacyList> {
  let cache = legacyListCaches.get(prisma);
  if (!cache) {
    cache = new Map();
    legacyListCaches.set(prisma, cache);
  }
  return cache;
}

function freshCached(prisma: object, businessId: string): CachedLegacyList | null {
  const entry = legacyListCaches.get(prisma)?.get(businessId);
  if (!entry) return null;
  const at = now();
  if (at - entry.readAt >= LEGACY_LIST_TTL_MS) return null;
  if (entry.readAt <= (invalidatedAt.get(businessId) ?? -Infinity)) return null;
  return entry;
}

function remember(prisma: object, businessId: string, keys: readonly string[], readAt: number): void {
  if (readAt <= (invalidatedAt.get(businessId) ?? -Infinity)) return;
  const cache = cacheFor(prisma);
  if (cache.size >= MAX_CACHED_BUSINESSES) {
    for (const [id, entry] of cache) {
      if (readAt - entry.readAt >= LEGACY_LIST_TTL_MS) cache.delete(id);
    }
    if (cache.size >= MAX_CACHED_BUSINESSES) cache.clear();
  }
  cache.set(businessId, { keys: [...keys], readAt });
}

export interface ResolveKeyToolSightOptions {
  /** The injected reader, when the caller has one; otherwise one is built on `prisma`. */
  legacyModules?: { getLegacyModules(businessId: string): Promise<readonly string[]> } | null;
  /** Told when a read failed and the fail-closed answer was used. */
  onReadFailure?: (part: 'legacy-list' | 'settings', error: unknown) => void;
}

/**
 * Resolves one business's sight. Never throws: when a read fails the answer is the fail-closed one and the caller
 * carries on. Only a successful legacy-list read is cached; the settings are read every time.
 *
 * FU-KTDH-PHONE-SIGHT-AGE: stamps `resolvedAt` with the oldest source-read timestamp (including cached `readAt`)
 * so a nearly expired cache entry cannot extend total lifetime past `CARRIED_SIGHT_MAX_AGE_MS`. If an invalidation
 * overlaps with an in-flight resolution, retries once so pre-invalidation reads are not stamped fresh.
 */
export async function resolveKeyToolSight(
  prisma: PrismaService | null | undefined,
  businessId: string,
  options: ResolveKeyToolSightOptions = {},
): Promise<KeyToolSight> {
  if (typeof businessId !== 'string' || businessId.trim().length === 0 || !prisma) {
    return failClosedKeyToolSight(typeof businessId === 'string' ? businessId : '');
  }
  const report = (part: 'legacy-list' | 'settings', error: unknown) => {
    try {
      options.onReadFailure?.(part, error);
    } catch (__nfErr) { __kfNfLogger.warn(`[key-tool-sight] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      /* a reporter's failure changes no answer */
    }
  };

  const resolveOnce = async (): Promise<{ sight: KeyToolSight; failed: boolean; resolvedAt: number }> => {
    const legacyRead = (async (): Promise<{ keys: readonly string[]; failed: boolean; readAt: number }> => {
      const cached = freshCached(prisma, businessId);
      if (cached) return { keys: cached.keys, failed: false, readAt: cached.readAt };
      const startedAt = now();
      try {
        const reader = options.legacyModules ?? new LegacyModulesService(prisma);
        const keys = await reader.getLegacyModules(businessId);
        if (!Array.isArray(keys)) throw new Error('legacy list read returned no list');
        remember(prisma, businessId, keys, startedAt);
        return { keys, failed: false, readAt: startedAt };
      } catch (error: unknown) {
        report('legacy-list', error);
        return { keys: [], failed: true, readAt: startedAt };
      }
    })();

    const settingsRead = (async (): Promise<{ settings: Record<string, unknown>; failed: boolean; readAt: number }> => {
      const startedAt = now();
      try {
        const row = await prisma.client.business.findUnique({ where: { id: businessId }, select: { metaData: true } });
        return { settings: readBusinessSettings(row?.metaData) as unknown as Record<string, unknown>, failed: false, readAt: startedAt };
      } catch (error: unknown) {
        report('settings', error);
        return { settings: readBusinessSettings(undefined) as unknown as Record<string, unknown>, failed: true, readAt: startedAt };
      }
    })();

    const [legacy, settings] = await Promise.all([legacyRead, settingsRead]);
    const resolvedAt = Math.min(legacy.readAt, settings.readAt);
    // Either read failing gives the whole fail-closed answer (no legacy modules AND every switch off): half an answer
    // could still open a module (a switch read without the list it is checked against, or the reverse).
    if (legacy.failed || settings.failed) {
      return { sight: failClosedKeyToolSight(businessId), failed: true, resolvedAt };
    }
    return {
      sight: keyToolSightFrom(businessId, legacy.keys, settings.settings, false, resolvedAt),
      failed: false,
      resolvedAt,
    };
  };

  const first = await resolveOnce();
  if (first.failed) return first.sight;
  if (isKeyToolSightFresh(first.sight, businessId)) return first.sight;
  const retried = await resolveOnce();
  if (retried.failed) return retried.sight;
  return isKeyToolSightFresh(retried.sight, businessId)
    ? retried.sight
    : failClosedKeyToolSight(businessId);
}

/**
 * FU-KTDH-PHONE-SIGHT-AGE: returns true iff `sight` belongs to `businessId`, carries a finite `resolvedAt`
 * timestamp, has not exceeded `maxAgeMs`, and has not been superseded by `invalidateKeyToolSight(businessId)`.
 * Missing or non-finite timestamps fail closed as stale so unstamped carried sights are always re-resolved.
 */
export function isKeyToolSightFresh(
  sight: KeyToolSight | null | undefined,
  businessId: string,
  maxAgeMs = CARRIED_SIGHT_MAX_AGE_MS,
): boolean {
  if (!sight || sight.businessId !== businessId) return false;
  if (typeof sight.resolvedAt !== 'number' || !Number.isFinite(sight.resolvedAt)) return false;
  const at = now();
  if (at - sight.resolvedAt >= maxAgeMs) return false;
  if (sight.resolvedAt <= (invalidatedAt.get(businessId) ?? -Infinity)) return false;
  return true;
}

/**
 * The sight a caller was given for this business (if still fresh), else a freshly resolved one.
 * A sight for another business, an aged carried sight, or an invalidated sight is never reused.
 */
export async function keyToolSightFor(
  prisma: PrismaService | null | undefined,
  businessId: string,
  given?: KeyToolSight | null,
  options?: ResolveKeyToolSightOptions,
): Promise<KeyToolSight> {
  if (given && isKeyToolSightFresh(given, businessId)) return given;
  return resolveKeyToolSight(prisma, businessId, options);
}

/**
 * Why `toolName` is refused for this business, resolving the sight only when the tool needs one (a hidden-module
 * tool). The unconditional removals and the argument gates are answered without a read.
 */
export async function keyToolSightRefusal(
  prisma: PrismaService | null | undefined,
  businessId: string,
  toolName: string,
  args?: unknown,
  given?: KeyToolSight | null,
  options?: ResolveKeyToolSightOptions,
): Promise<string | null> {
  if (!v1ToolNeedsSight(toolName)) return v1ToolSightRefusal(toolName, () => 'off', args);
  const sight = await keyToolSightFor(prisma, businessId, given, options);
  return sight.refusal(toolName, args);
}

/**
 * `invocationRefusal` for a proposal-shaped record, resolving the sight only when some name it carries is a
 * hidden-module tool.
 */
export async function keyToolSightInvocationRefusal(
  prisma: PrismaService | null | undefined,
  businessId: string,
  toolOrActionName: string | null | undefined,
  payload?: unknown,
  given?: KeyToolSight | null,
  options?: ResolveKeyToolSightOptions,
): Promise<string | null> {
  // The unconditional removals and the argument gates of every name the invocation carries, with its arguments
  // (GUARD-KEY-TOOL-SIGHT, review round 2: a wrapped tool's gated argument is refused as a direct one is).
  const unconditional = v1ToolRefusalReasonForInvocation(
    toolOrActionName,
    payload,
    undefined,
    undefined,
    (name, args) => v1ToolRefusalReason(name) ?? v1ToolArgumentRefusalReason(name, args),
  );
  if (unconditional) return unconditional;
  const needsSight =
    v1ToolRefusalReasonForInvocation(toolOrActionName, payload, undefined, undefined, (name) =>
      v1HiddenModuleForTool(name) ? 'needs sight' : null,
    ) === 'needs sight';
  if (!needsSight) return null;
  const sight = await keyToolSightFor(prisma, businessId, given, options);
  return sight.invocationRefusal(toolOrActionName, payload);
}

/** The sight a dispatch context carries (`KeyDispatchAction.toolSight`), if it carries a fresh one for this business. */
export function toolSightCarriedBy(ctx: unknown, businessId: string): KeyToolSight | null {
  if (!ctx || typeof ctx !== 'object') return null;
  const sight = (ctx as { toolSight?: unknown }).toolSight as KeyToolSight | undefined;
  if (!sight || typeof sight.refusal !== 'function' || !isKeyToolSightFresh(sight, businessId)) return null;
  return sight;
}
