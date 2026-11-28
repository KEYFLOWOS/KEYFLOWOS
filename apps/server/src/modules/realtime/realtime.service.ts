import { Injectable } from '@nestjs/common';
import { Subject, Observable, from } from 'rxjs';
import { concatMap, filter, map } from 'rxjs/operators';
import { isCanonicalModule, type CanonicalModule } from '../../core/authority/module-vocabulary';
import { modulesFromIdentifiers } from '../ai/memory-classification';
import type { ModuleSight } from '../key-cortex/key-cortex-prompt-context.service';
import {
  ALL_EVENT_DOMAIN_MODULES,
  backstopTextStatesExpense,
  backstopTextStatesMoney,
  backstopTextStatesSecret,
} from '../key-cortex/memory-class-read-projection';

export interface RealtimeEvent {
  businessId: string;
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
  /** Internal module scope metadata used to filter SSE subscribers; stripped before wire serialization. */
  requiredModule?: CanonicalModule | null;
  /** Internal multi-module scope metadata used to filter SSE subscribers; stripped before wire serialization. */
  requiredModules?: readonly CanonicalModule[] | null;
}

const SOURCE_MODULE_ALIASES: Readonly<Record<string, readonly CanonicalModule[]>> = {
  finance: ['revenue'],
  commerce: ['revenue'],
  sales: ['revenue'],
  billing: ['revenue'],
  invoices: ['revenue'],
  payments: ['revenue'],
  contracts: ['revenue'],
  marketing: ['content'],
  social: ['content'],
  campaigns: ['content'],
  temporal: ['bookings'],
  calendar: ['bookings'],
  appointments: ['bookings'],
  governance: ['settings', 'ai'],
  flow: ['automations'],
  flows: ['automations'],
  workflows: ['automations'],
  key_ai: ['ai'],
  key: ['ai'],
  cortex: ['ai'],
  contacts: ['crm'],
  leads: ['crm'],
  deals: ['crm'],
  tasks: ['operations'],
  command: ['operations'],
  inbox: ['operations'],
  helpdesk: ['operations'],
  support: ['operations'],
  procurement: ['expenses'],
  vendors: ['expenses'],
  store: ['storefront'],
  catalog: ['storefront'],
  products: ['storefront'],
  orders: ['storefront'],
};

function safeStringifyPayload(value: unknown): string | null {
  try {
    const serialized = JSON.stringify(value ?? null);
    return typeof serialized === 'string' ? serialized : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a raw `CommandItem.sourceModule` (plus optional `sourceType`, `category`,
 * and contact-naming flag) into canonical modules. Any non-empty unrecognized
 * `sourceModule` fails closed to `ALL_EVENT_DOMAIN_MODULES`.
 */
export function resolveCommandSourceModules(
  rawSourceModule?: string | null,
  opts?: { sourceType?: string | null; category?: string | null; namesContact?: boolean },
): CanonicalModule[] {
  const mods = new Set<CanonicalModule>();

  if (typeof rawSourceModule === 'string' && rawSourceModule.trim().length > 0) {
    const lower = rawSourceModule.trim().toLowerCase();
    if (isCanonicalModule(lower)) {
      mods.add(lower);
    } else if (Object.prototype.hasOwnProperty.call(SOURCE_MODULE_ALIASES, lower)) {
      for (const m of SOURCE_MODULE_ALIASES[lower]) mods.add(m);
    } else {
      const inferred = modulesFromIdentifiers(lower);
      if (inferred.length > 0) {
        for (const m of inferred) mods.add(m);
      } else {
        for (const m of ALL_EVENT_DOMAIN_MODULES) mods.add(m);
      }
    }
  }

  for (const m of modulesFromIdentifiers(opts?.sourceType, opts?.category)) {
    mods.add(m);
  }
  if (opts?.namesContact) {
    mods.add('crm');
  }

  return [...mods].sort();
}

/**
 * P314 FG-SEC-READ-CENSUS-SECRETS-SSE: per-event module-scope filter for
 * RealtimeController SSE subscribers (fail-closed on malformed/unserializable/unknown
 * events, unconditional secret defense, requiredModule/requiredModules/sourceModule
 * enforcement, and universal money/expense backstops across flow.* and command.*).
 */
export function canReadRealtimeEvent(event: RealtimeEvent, sight: ModuleSight): boolean {
  if (!event || typeof event !== 'object' || typeof event.type !== 'string' || event.type.length === 0) {
    return false;
  }

  const serialized = safeStringifyPayload(event.payload);
  if (serialized === null) {
    return false;
  }
  if (backstopTextStatesSecret(event.type) || backstopTextStatesSecret(serialized)) {
    return false;
  }

  if (event.requiredModule !== undefined && event.requiredModule !== null) {
    if (typeof event.requiredModule !== 'string' || !isCanonicalModule(event.requiredModule)) {
      return false;
    }
    if (!sight(event.requiredModule)) {
      return false;
    }
  }

  if (event.requiredModules !== undefined && event.requiredModules !== null) {
    if (!Array.isArray(event.requiredModules)) {
      return false;
    }
    for (const mod of event.requiredModules) {
      if (typeof mod !== 'string' || !isCanonicalModule(mod) || !sight(mod)) {
        return false;
      }
    }
  }

  const rawPayloadSourceModule =
    event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)
      ? event.payload.sourceModule
      : undefined;
  if (rawPayloadSourceModule !== undefined && rawPayloadSourceModule !== null) {
    if (typeof rawPayloadSourceModule !== 'string' || rawPayloadSourceModule.trim().length === 0) {
      return false;
    }
    const resolved = resolveCommandSourceModules(rawPayloadSourceModule);
    for (const mod of resolved) {
      if (!sight(mod)) return false;
    }
  }

  const text = `${event.type} ${serialized}`;
  if (backstopTextStatesMoney(text) && !sight('revenue')) return false;
  if (backstopTextStatesExpense(text) && !sight('expenses')) return false;

  if (event.type.startsWith('flow.')) {
    return sight('automations');
  }
  if (event.type.startsWith('command.')) {
    return sight('operations');
  }
  return false;
}

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<RealtimeEvent>();

  emit(event: Omit<RealtimeEvent, 'timestamp'>) {
    this.events$.next({ ...event, timestamp: new Date().toISOString() });
  }

  streamForBusiness(
    businessId: string,
    predicate: (event: RealtimeEvent) => boolean | Promise<boolean> = () => false,
  ): Observable<MessageEvent> {
    return this.events$.pipe(
      filter((e) => Boolean(e) && e.businessId === businessId),
      concatMap((e) =>
        from(
          Promise.resolve()
            .then(() => predicate(e))
            .then((allowed) => ({ event: e, allowed: Boolean(allowed) }))
            .catch(() => ({ event: e, allowed: false })),
        ),
      ),
      filter((entry) => entry.allowed),
      map(({ event: e }) => {
        const {
          requiredModule: _requiredModule,
          requiredModules: _requiredModules,
          ...wireEvent
        } = e;
        void _requiredModule;
        void _requiredModules;
        return { data: JSON.stringify(wireEvent) } as MessageEvent;
      }),
    );
  }
}
