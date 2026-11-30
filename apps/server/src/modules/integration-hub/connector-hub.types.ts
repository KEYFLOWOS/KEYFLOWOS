/**
 * ── S2-E10 Connector Hub Types ─────────────────────────────────────────
 * Canonical types for 1-Click Connector Hub readiness, SANDBOX/LIVE mode
 * governance, proactive token auto-refresh planning, and Drive->CDN
 * brand-locked creative media bridge validation.
 * ───────────────────────────────────────────────────────────────────────
 */

export type ConnectorExecutionMode = 'SANDBOX' | 'LIVE';

export type ConnectorTokenHealth =
  | 'valid'
  | 'expiring_soon'
  | 'expired'
  | 'missing'
  | 'not_applicable';

export type ConnectorRefreshPriority =
  | 'none'
  | 'scheduled'
  | 'urgent'
  | 'reconnect_required';

export type ConnectorHubConnectionState =
  | 'connected'
  | 'disconnected'
  | 'error'
  | 'expired';

export type MediaBridgeTargetFormat =
  | 'meta_instagram_reel'
  | 'meta_instagram_carousel'
  | 'meta_facebook_post'
  | 'tiktok_video'
  | 'linkedin_post'
  | 'google_gbp_post';

export type MediaBridgeSourceType = 'google_drive' | 'https_url';

export interface ConnectorProviderBlueprint {
  providerKey: string;
  integrationKeyAliases?: readonly string[];
  name: string;
  category: 'google' | 'social' | 'communication' | 'commerce' | 'payment';
  storageSource: 'integration' | 'social';
  socialPlatform?: 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN' | 'TWITTER' | 'TIKTOK';
  /** Each entry is an alias group (any non-empty env var in the group satisfies the slot). */
  requiredEnvVarGroups: readonly (readonly string[])[];
  requiredScopes: readonly string[];
  pkceEnforced: boolean;
  oauthLaunchPath: string;
  supportsRefresh: boolean;
  sandboxSupported: boolean;
}

export interface ConnectorReadinessEntry {
  providerKey: string;
  name: string;
  category: ConnectorProviderBlueprint['category'];
  envConfigured: boolean;
  missingEnvVars: string[];
  connectionStatus: ConnectorHubConnectionState;
  connectedAccountCount: number;
  executionMode: ConnectorExecutionMode;
  pkceEnforced: boolean;
  oauthLaunchPath: string;
  tokenHealth: ConnectorTokenHealth;
  tokenExpiresAt: string | null;
  hasRefreshToken: boolean;
  missingRequiredScopes: string[];
  refreshPriority: ConnectorRefreshPriority;
  canPromoteToLive: boolean;
  liveBlockReasons: string[];
}

export interface ConnectorHubReadinessReport {
  businessId: string;
  evaluatedAt: string;
  proactiveRefreshLeadMinutes: number;
  summary: {
    totalProviders: number;
    envConfiguredCount: number;
    connectedCount: number;
    liveModeCount: number;
    urgentRefreshCount: number;
    reconnectRequiredCount: number;
  };
  providers: ConnectorReadinessEntry[];
}

export interface BrandMediaGuardrails {
  prohibitedClaims: string[];
  brandPaletteHexes: string[];
  enforceBrandPalette: boolean;
}

export interface ConnectorHubPolicy {
  version: 1;
  proactiveRefreshLeadMinutes: number;
  providerModes: Record<string, ConnectorExecutionMode>;
  brandMediaGuardrails: BrandMediaGuardrails;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ConnectorRefreshPlanItem {
  providerKey: string;
  connectionId: string;
  storageSource: 'integration' | 'social';
  priority: Exclude<ConnectorRefreshPriority, 'none'>;
  tokenHealth: ConnectorTokenHealth;
  tokenExpiresAt: string | null;
  minutesRemaining: number | null;
  hasRefreshToken: boolean;
  recommendedAction: 'auto_refresh' | 'reconnect_oauth';
}

export interface ConnectorRefreshPlan {
  businessId: string;
  evaluatedAt: string;
  leadMinutes: number;
  items: ConnectorRefreshPlanItem[];
}

export interface MediaBridgeValidationInput {
  targetFormat: MediaBridgeTargetFormat;
  sourceType: MediaBridgeSourceType;
  sourceRef: string;
  mimeType: string;
  sizeBytes: number;
  widthPx: number;
  heightPx: number;
  durationSeconds?: number;
  caption?: string;
  overlayText?: string;
  dominantHexColors?: string[];
}

export interface MediaBridgeViolation {
  code:
    | 'UNSUPPORTED_FORMAT'
    | 'INVALID_SOURCE_TYPE'
    | 'INVALID_DRIVE_FILE_ID'
    | 'INVALID_SOURCE_URL'
    | 'INSECURE_URL_SCHEME'
    | 'URL_EMBEDDED_CREDENTIALS'
    | 'SSRF_BLOCKED_HOST'
    | 'UNSUPPORTED_MIME_TYPE'
    | 'FILE_SIZE_EXCEEDED'
    | 'INVALID_DIMENSIONS'
    | 'INVALID_ASPECT_RATIO'
    | 'DURATION_REQUIRED'
    | 'DURATION_EXCEEDED'
    | 'PROHIBITED_BRAND_CLAIM'
    | 'OFF_PALETTE_COLOR'
    | 'INVALID_HEX_COLOR'
    | 'TEXT_LENGTH_EXCEEDED';
  field: string;
  message: string;
}

export interface MediaBridgeValidationResult {
  valid: boolean;
  targetFormat: string;
  computedAspectRatio: number | null;
  violations: MediaBridgeViolation[];
}

export interface UpdateBrandMediaGuardrailsInput {
  proactiveRefreshLeadMinutes?: number;
  prohibitedClaims?: string[];
  brandPaletteHexes?: string[];
  enforceBrandPalette?: boolean;
}
