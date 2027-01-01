/**
 * Single authoritative UH-02 sync capability taxonomy shared across
 * `KeyConnector` and `IntegrationHub` (zero cross-module imports).
 */
export type ProviderSyncCapability = 'PULL_SYNC' | 'WEBHOOK_ONLY' | 'CATALOG';

export const LIVE_PULL_SYNC_PROVIDERS: ReadonlySet<string> = new Set([
  'google_calendar',
  'google_contacts',
  'stripe',
  'shopify',
]);

export const WEBHOOK_ONLY_PROVIDERS: ReadonlySet<string> = new Set([
  'whatsapp',
  'whatsapp_business',
  'wipay',
  'zapier',
]);

export function resolveProviderSyncCapability(providerKey: string): ProviderSyncCapability {
  const key = providerKey.toLowerCase();
  if (LIVE_PULL_SYNC_PROVIDERS.has(key)) return 'PULL_SYNC';
  if (WEBHOOK_ONLY_PROVIDERS.has(key)) return 'WEBHOOK_ONLY';
  return 'CATALOG';
}
