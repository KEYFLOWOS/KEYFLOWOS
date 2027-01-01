import { Injectable, Logger } from '@nestjs/common';
import {
  KeyConnectorProviderDef,
  ProviderCategory,
} from '../key-connector.types';
import { registerExternalProviderCatalog } from './catalog/external-providers.catalog';
import { registerInternalProviderCatalog } from './catalog/internal-providers.catalog';
import { resolveProviderSyncCapability } from '../sync/sync-adapter-registrar.service';

/**
 * ── Provider Registry Service ──────────────────────────────────────────
 * Maintains the unified registry of ALL providers — both external
 * (OAuth/API-based integrations) and internal (KeyFlowOS business modules).
 *
 * External providers (16) mirror IntegrationHub:
 *   Google, Microsoft, Payment, Communication, Marketing, Form, Automation
 *
 * Internal providers (19) mirror KeyCortex routing targets:
 *   CRM, Commerce, Bookings, Content, Communications, Flow, Autopilot,
 *   Temporal, Inbox, Genome, Intelligence, Notifications, Projects,
 *   Social, Analytics, Finance, Settings, Activity, KeyStore
 * ───────────────────────────────────────────────────────────────────────
 */

@Injectable()
export class ProviderRegistryService {
  private readonly logger = new Logger(ProviderRegistryService.name);

  /** In-memory registry of all provider definitions. */
  private readonly providers: Map<string, KeyConnectorProviderDef> = new Map();

  constructor() {
    registerExternalProviderCatalog((def) => this.register(def));
    registerInternalProviderCatalog((def) => this.register(def));
    this.logger.log(
      `ProviderRegistry initialised with ${this.providers.size} providers`,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Public API
  // ═══════════════════════════════════════════════════════════════════════

  /** Return every registered provider definition (DM-05 SHA-256 preserved bit-for-bit). */
  getAllProviders(): KeyConnectorProviderDef[] {
    return Array.from(this.providers.values());
  }

  /** Return honest UH-02 sync capability taxonomy for an external provider key. */
  getProviderSyncCapability(key: string) {
    const def = this.providers.get(key);
    if (!def || def.isInternal) return undefined;
    return def.syncCapability ?? resolveProviderSyncCapability(def.key);
  }

  /** Return all providers annotated with honest UH-02 `syncCapability` for external providers. */
  getAllProvidersWithSyncCapability(): KeyConnectorProviderDef[] {
    return this.getAllProviders().map((def) =>
      def.isInternal
        ? def
        : { ...def, syncCapability: def.syncCapability ?? resolveProviderSyncCapability(def.key) },
    );
  }

  /** Return a single provider by its unique key. */
  getProvider(key: string): KeyConnectorProviderDef | undefined {
    return this.providers.get(key);
  }

  /** Filter providers by category. */
  getProvidersByCategory(
    category: ProviderCategory,
  ): KeyConnectorProviderDef[] {
    return this.getAllProviders().filter((p) => p.category === category);
  }

  /** Return only external providers (authType !== 'internal'). */
  getExternalProviders(): KeyConnectorProviderDef[] {
    return this.getAllProviders().filter((p) => !p.isInternal);
  }

  /** Return only internal providers (authType === 'internal'). */
  getInternalProviders(): KeyConnectorProviderDef[] {
    return this.getAllProviders().filter((p) => p.isInternal);
  }

  /** Return metadata for every category that has at least one provider. */
  getProviderCategories(): Array<{
    key: ProviderCategory;
    label: string;
    count: number;
  }> {
    const all = this.getAllProviders();
    const categoryMap = new Map<ProviderCategory, number>();

    for (const p of all) {
      categoryMap.set(p.category, (categoryMap.get(p.category) ?? 0) + 1);
    }

    return Array.from(categoryMap.entries()).map(([key, count]) => ({
      key,
      label: this.categoryLabel(key),
      count,
    }));
  }


  // ═══════════════════════════════════════════════════════════════════════
  // Helpers
  // ═══════════════════════════════════════════════════════════════════════

  private register(def: KeyConnectorProviderDef): void {
    this.providers.set(def.key, def);
  }

  private categoryLabel(key: ProviderCategory): string {
    const labels: Record<ProviderCategory, string> = {
      google: 'Google',
      microsoft: 'Microsoft',
      payment: 'Payment',
      communication: 'Communication',
      marketing: 'Marketing',
      social: 'Social',
      automation: 'Automation',
      form: 'Forms',
      internal: 'Internal Modules',
    };
    return labels[key] ?? key;
  }
}
