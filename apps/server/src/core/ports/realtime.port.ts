import type { CanonicalModule } from '../authority/module-vocabulary';
import { isCanonicalModule } from '../authority/module-vocabulary';
import {
  ALL_EVENT_DOMAIN_MODULES,
  backstopTextStatesExpense,
  backstopTextStatesMoney,
} from '../memory/memory-class-read-projection';

/**
 * Hexagonal Architecture Port for Realtime SSE Event Broadcasts (Wave 11 ARCH-DAG-02).
 *
 * Decouples `CommandModule` and `FlowModule` from `RealtimeModule`, peeling both
 * `command` and `realtime` out of the NestJS module SCC while keeping `RealtimeService`
 * globally bound via `@Global() RealtimeModule`.
 */
export const REALTIME_PORT = Symbol.for('KEYFLOWOS.PORT.REALTIME');

export interface RealtimePortEvent {
  businessId: string;
  type: string;
  payload: Record<string, unknown>;
  timestamp?: string;
  requiredModule?: CanonicalModule | null;
  requiredModules?: readonly CanonicalModule[] | null;
}

export interface CommandSourceModuleOptions {
  sourceType?: string | null;
  category?: string | null;
  actionType?: string | null;
  namesContact?: boolean;
}

export interface RealtimePort {
  emit(event: Omit<RealtimePortEvent, 'timestamp'>): void;
  resolveCommandSourceModules?(
    rawSourceModule?: string | null,
    opts?: CommandSourceModuleOptions,
  ): CanonicalModule[];
}

export type CommandSourceModulesResolver = (
  rawSourceModule?: string | null,
  opts?: CommandSourceModuleOptions,
) => CanonicalModule[];

const FALLBACK_SOURCE_MODULE_ALIASES: Readonly<Record<string, readonly CanonicalModule[]>> = {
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

const FALLBACK_COMMAND_CATEGORY_ALIASES: Readonly<Record<string, readonly CanonicalModule[]>> = {
  money: ['revenue'],
  sales: ['revenue'],
  marketing: ['content'],
  governance: ['settings', 'ai'],
  time: ['bookings'],
  people: ['crm'],
};

let registeredResolver: CommandSourceModulesResolver | null = null;

export function registerCommandSourceModulesResolver(fn: CommandSourceModulesResolver): void {
  registeredResolver = fn;
}

export function resolveCommandSourceModulesFallback(
  rawSourceModule?: string | null,
  opts?: CommandSourceModuleOptions,
): CanonicalModule[] {
  if (registeredResolver) return registeredResolver(rawSourceModule, opts);
  const mods = new Set<CanonicalModule>();
  if (typeof rawSourceModule === 'string' && rawSourceModule.trim().length > 0) {
    const lower = rawSourceModule.trim().toLowerCase();
    if (isCanonicalModule(lower)) {
      mods.add(lower);
    } else if (Object.prototype.hasOwnProperty.call(FALLBACK_SOURCE_MODULE_ALIASES, lower)) {
      for (const m of FALLBACK_SOURCE_MODULE_ALIASES[lower]) mods.add(m);
    } else {
      for (const m of ALL_EVENT_DOMAIN_MODULES) mods.add(m);
    }
  }
  if (typeof opts?.category === 'string' && opts.category.trim().length > 0) {
    const catLower = opts.category.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(FALLBACK_COMMAND_CATEGORY_ALIASES, catLower)) {
      for (const m of FALLBACK_COMMAND_CATEGORY_ALIASES[catLower]) mods.add(m);
    }
  }
  const metaTexts = [opts?.sourceType, opts?.category, opts?.actionType];
  if (metaTexts.some((t) => backstopTextStatesMoney(t))) mods.add('revenue');
  if (metaTexts.some((t) => backstopTextStatesExpense(t))) mods.add('expenses');
  if (opts?.namesContact) mods.add('crm');
  return [...mods].sort();
}
