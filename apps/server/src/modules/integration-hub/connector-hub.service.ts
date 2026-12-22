import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import type { ConnectorExecutionMode, ConnectorHubConnectionState, ConnectorHubPolicy, ConnectorHubReadinessReport, ConnectorProviderBlueprint, ConnectorReadinessEntry, ConnectorRefreshPlan, ConnectorRefreshPlanItem, ConnectorRefreshPriority, ConnectorTokenHealth, MediaBridgeValidationInput, MediaBridgeValidationResult, UpdateBrandMediaGuardrailsInput } from './connector-hub.types';
import { CONNECTOR_HUB_ENV_TOKEN, URGENT_REFRESH_WINDOW_MINUTES, MIN_REFRESH_LEAD_MINUTES, MAX_REFRESH_LEAD_MINUTES, MAX_PALETTE_COLORS, HEX_COLOR_RE, FORBIDDEN_KEYS, CONNECTOR_PROVIDER_BLUEPRINTS, BLUEPRINT_MAP, isPlainRecord, truncateReflected, compareAscii, normalizeClaimText, parseStoredPolicy, parseScopes, parseExpiryMs, normalizeConnectionStatus, hasNonEmptyStringField, type EvaluatedSingleConnection } from './connector-hub.helpers';
import { ConnectorHubMediaBridgeDelegate, type ConnectorHubMediaBridgeHost } from './delegates/connector-hub-media-bridge.delegate';

export { CONNECTOR_HUB_ENV_TOKEN, CONNECTOR_PROVIDER_BLUEPRINTS } from './connector-hub.helpers';

@Injectable()
export class ConnectorHubService {
  private readonly env: Record<string, string | undefined>;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(CONNECTOR_HUB_ENV_TOKEN)
    envSource?: Record<string, string | undefined>,
  ) {
    this.env = envSource ?? process.env;
  }

  private _mediaBridgeDelegate?: ConnectorHubMediaBridgeDelegate;
  private get mediaBridgeDelegate(): ConnectorHubMediaBridgeDelegate {
    return (this._mediaBridgeDelegate ??= new ConnectorHubMediaBridgeDelegate(this as unknown as ConnectorHubMediaBridgeHost));
  }

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  private assertActorId(actorId: string): string {
    if (typeof actorId !== 'string' || actorId.trim().length === 0) {
      throw new BadRequestException('actorId must be a non-empty string');
    }
    return actorId.trim();
  }

  async getPolicy(businessId: string): Promise<ConnectorHubPolicy> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    return parseStoredPolicy(business.metaData);
  }

  private evaluateSingleConnection(
    blueprint: ConnectorProviderBlueprint,
    policy: ConnectorHubPolicy,
    nowMs: number,
    row: Record<string, unknown>,
  ): EvaluatedSingleConnection {
    let connectionId: string | null;
    let connectionStatus: ConnectorHubConnectionState;
    let grantedScopes: Set<string>;
    let expiry: { present: boolean; valid: boolean; ms: number | null };
    let hasRefreshToken: boolean;
    let hasCredential: boolean;

    if (blueprint.storageSource === 'social') {
      connectionId = typeof row.id === 'string' ? row.id : null;
      connectionStatus = normalizeConnectionStatus(row.status);
      grantedScopes = parseScopes(row.scopes);
      expiry = parseExpiryMs(row.expiresAt);
      hasRefreshToken =
        blueprint.supportsRefresh &&
        typeof row.refreshToken === 'string' &&
        row.refreshToken.trim().length > 0;
      hasCredential = typeof row.token === 'string' && row.token.trim().length > 0;
    } else {
      connectionId = typeof row.id === 'string' ? row.id : null;
      connectionStatus = normalizeConnectionStatus(row.status);
      grantedScopes = parseScopes(row.scopes);
      const authData = isPlainRecord(row.authData) ? row.authData : {};
      expiry = parseExpiryMs(authData.expiresAt);
      hasRefreshToken =
        blueprint.supportsRefresh &&
        typeof authData.refreshToken === 'string' &&
        authData.refreshToken.trim().length > 0;
      const hasAuthDataRef =
        typeof row.authDataRef === 'string' && row.authDataRef.trim().length > 0;
      hasCredential =
        hasAuthDataRef ||
        hasNonEmptyStringField(authData, [
          'accessToken',
          'apiKey',
          'secretKey',
          'apiToken',
          'token',
        ]);
    }

    const missingRequiredScopes = blueprint.requiredScopes.filter(
      (s) => !grantedScopes.has(s),
    );

    let tokenHealth: ConnectorTokenHealth;
    let minutesRemaining: number | null = null;
    let refreshPriority: ConnectorRefreshPriority = 'none';

    if (connectionStatus === 'disconnected') {
      tokenHealth = blueprint.supportsRefresh ? 'missing' : 'not_applicable';
    } else if (!hasCredential) {
      // Fail-closed: missing or blank credential ALWAYS blocks LIVE promotion
      tokenHealth = 'missing';
      refreshPriority = 'reconnect_required';
    } else if (connectionStatus === 'expired') {
      tokenHealth = 'expired';
      refreshPriority =
        blueprint.supportsRefresh && hasRefreshToken ? 'urgent' : 'reconnect_required';
    } else if (connectionStatus === 'error') {
      tokenHealth = 'expired';
      refreshPriority = 'reconnect_required';
    } else if (!expiry.valid) {
      tokenHealth = 'expired';
      refreshPriority = 'reconnect_required';
    } else if (!blueprint.supportsRefresh && !expiry.present) {
      tokenHealth = 'valid';
    } else if (expiry.ms !== null) {
      const remainingMs = expiry.ms - nowMs;
      minutesRemaining = Math.floor(remainingMs / 60_000);
      const leadWindowMs = policy.proactiveRefreshLeadMinutes * 60_000;
      const urgentWindowMs = URGENT_REFRESH_WINDOW_MINUTES * 60_000;

      if (remainingMs <= 0) {
        tokenHealth = 'expired';
        refreshPriority =
          blueprint.supportsRefresh && hasRefreshToken
            ? 'urgent'
            : 'reconnect_required';
      } else if (remainingMs <= leadWindowMs) {
        tokenHealth = 'expiring_soon';
        if (!blueprint.supportsRefresh || !hasRefreshToken) {
          refreshPriority = 'reconnect_required';
        } else if (remainingMs <= urgentWindowMs) {
          refreshPriority = 'urgent';
        } else {
          refreshPriority = 'scheduled';
        }
      } else {
        tokenHealth = 'valid';
      }
    } else {
      tokenHealth = 'valid';
    }

    return {
      connectionId,
      connectionStatus,
      tokenHealth,
      tokenExpiresAt:
        expiry.valid && expiry.ms !== null
          ? new Date(expiry.ms).toISOString()
          : null,
      minutesRemaining,
      hasRefreshToken,
      missingRequiredScopes,
      refreshPriority,
    };
  }

  private evaluateProviderEntries(
    blueprint: ConnectorProviderBlueprint,
    policy: ConnectorHubPolicy,
    nowMs: number,
    rows: Array<Record<string, unknown>>,
  ): {
    entry: ConnectorReadinessEntry;
    evaluatedRows: EvaluatedSingleConnection[];
  } {
    const missingEnvVars: string[] = [];
    for (const group of blueprint.requiredEnvVarGroups) {
      const satisfied = group.some((envKey) => {
        const val = this.env[envKey];
        return typeof val === 'string' && val.trim().length > 0;
      });
      if (!satisfied) {
        missingEnvVars.push(group[0]);
      }
    }
    const envConfigured = missingEnvVars.length === 0;
    const executionMode: ConnectorExecutionMode =
      policy.providerModes[blueprint.providerKey] ?? 'SANDBOX';

    const evaluatedRows = rows.map((row) =>
      this.evaluateSingleConnection(blueprint, policy, nowMs, row),
    );

    const priorityRank: Record<ConnectorRefreshPriority, number> = {
      none: 0,
      scheduled: 1,
      urgent: 2,
      reconnect_required: 3,
    };
    const healthRank: Record<ConnectorTokenHealth, number> = {
      not_applicable: 0,
      valid: 1,
      expiring_soon: 2,
      missing: 3,
      expired: 4,
    };

    const connectedRows = evaluatedRows.filter(
      (r) => r.connectionStatus === 'connected',
    );
    const activeOrBrokenRows = evaluatedRows.filter(
      (r) => r.connectionStatus !== 'disconnected',
    );

    let connectionStatus: ConnectorHubConnectionState = 'disconnected';
    let tokenHealth: ConnectorTokenHealth = blueprint.supportsRefresh
      ? 'missing'
      : 'not_applicable';
    let tokenExpiresAt: string | null = null;
    let hasRefreshToken = false;
    let missingRequiredScopes: string[] = [...blueprint.requiredScopes];
    let refreshPriority: ConnectorRefreshPriority = 'none';

    if (activeOrBrokenRows.length > 0) {
      // Fail-closed aggregation across all non-disconnected accounts on this provider
      const hasError = activeOrBrokenRows.some((r) => r.connectionStatus === 'error');
      const hasExpired = activeOrBrokenRows.some(
        (r) => r.connectionStatus === 'expired',
      );
      if (hasError) connectionStatus = 'error';
      else if (hasExpired) connectionStatus = 'expired';
      else connectionStatus = 'connected';

      // Worst token health & refresh priority across all active/broken accounts
      tokenHealth = activeOrBrokenRows.reduce<ConnectorTokenHealth>(
        (worst, cur) =>
          healthRank[cur.tokenHealth] > healthRank[worst] ? cur.tokenHealth : worst,
        activeOrBrokenRows[0].tokenHealth,
      );
      refreshPriority = activeOrBrokenRows.reduce<ConnectorRefreshPriority>(
        (worst, cur) =>
          priorityRank[cur.refreshPriority] > priorityRank[worst]
            ? cur.refreshPriority
            : worst,
        'none',
      );

      // Earliest expiry across active accounts
      const sortedExpiries = activeOrBrokenRows
        .map((r) => r.tokenExpiresAt)
        .filter((x): x is string => x !== null)
        .sort(compareAscii);
      tokenExpiresAt = sortedExpiries[0] ?? null;

      // Refresh token present only if all active accounts hold one
      hasRefreshToken = activeOrBrokenRows.every((r) => r.hasRefreshToken);

      // Union of missing required scopes across active accounts (fail closed)
      const missingSet = new Set<string>();
      for (const r of activeOrBrokenRows) {
        for (const s of r.missingRequiredScopes) missingSet.add(s);
      }
      missingRequiredScopes = blueprint.requiredScopes.filter((s) =>
        missingSet.has(s),
      );
    }

    const liveBlockReasons: string[] = [];
    if (!envConfigured) {
      liveBlockReasons.push(
        `Missing required server environment configuration: ${missingEnvVars.join(', ')}`,
      );
    }
    if (connectionStatus !== 'connected' || connectedRows.length === 0) {
      liveBlockReasons.push(
        `Provider connection is "${connectionStatus}" (must be "connected")`,
      );
    }
    if (tokenHealth === 'expired' || tokenHealth === 'missing') {
      liveBlockReasons.push(
        `Provider token health is "${tokenHealth}" (valid non-expired credential required)`,
      );
    }
    if (refreshPriority === 'reconnect_required') {
      liveBlockReasons.push(
        'Provider requires OAuth reconnection before LIVE promotion (missing refresh capability or unhealthy token)',
      );
    }
    if (missingRequiredScopes.length > 0) {
      liveBlockReasons.push(
        `Missing required OAuth scopes: ${missingRequiredScopes.join(', ')}`,
      );
    }

    return {
      evaluatedRows,
      entry: {
        providerKey: blueprint.providerKey,
        name: blueprint.name,
        category: blueprint.category,
        envConfigured,
        missingEnvVars,
        connectionStatus,
        connectedAccountCount: connectedRows.length,
        executionMode,
        pkceEnforced: blueprint.pkceEnforced,
        oauthLaunchPath: blueprint.oauthLaunchPath,
        tokenHealth,
        tokenExpiresAt,
        hasRefreshToken,
        missingRequiredScopes,
        refreshPriority,
        canPromoteToLive: liveBlockReasons.length === 0,
        liveBlockReasons,
      },
    };
  }

  private collectRowsForBlueprint(
    blueprint: ConnectorProviderBlueprint,
    integrationRows: Array<Record<string, unknown>>,
    socialRows: Array<Record<string, unknown>>,
  ): Array<Record<string, unknown>> {
    if (blueprint.storageSource === 'social') {
      const target = blueprint.socialPlatform;
      if (!target) return [];
      return socialRows.filter(
        (r) => typeof r.platform === 'string' && r.platform.toUpperCase() === target,
      );
    }
    const keys = new Set<string>([
      blueprint.providerKey,
      ...(blueprint.integrationKeyAliases ?? []),
    ]);
    return integrationRows.filter(
      (r) => typeof r.providerKey === 'string' && keys.has(r.providerKey),
    );
  }

  async getHubReadiness(
    businessId: string,
    nowMs?: number,
  ): Promise<ConnectorHubReadinessReport> {
    const resolvedNow = this.resolveNowMs(nowMs);
    const [policy, integrationRows, socialRows] = await Promise.all([
      this.getPolicy(businessId),
      this.prisma.client.integrationConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);

    const integrationList = integrationRows as unknown as Array<Record<string, unknown>>;
    const socialList = socialRows as unknown as Array<Record<string, unknown>>;

    const providers: ConnectorReadinessEntry[] = CONNECTOR_PROVIDER_BLUEPRINTS.map(
      (bp) =>
        this.evaluateProviderEntries(
          bp,
          policy,
          resolvedNow,
          this.collectRowsForBlueprint(bp, integrationList, socialList),
        ).entry,
    );

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      proactiveRefreshLeadMinutes: policy.proactiveRefreshLeadMinutes,
      summary: {
        totalProviders: providers.length,
        envConfiguredCount: providers.filter((p) => p.envConfigured).length,
        connectedCount: providers.filter((p) => p.connectionStatus === 'connected')
          .length,
        liveModeCount: providers.filter((p) => p.executionMode === 'LIVE').length,
        urgentRefreshCount: providers.filter((p) => p.refreshPriority === 'urgent')
          .length,
        reconnectRequiredCount: providers.filter(
          (p) => p.refreshPriority === 'reconnect_required',
        ).length,
      },
      providers,
    };
  }

  async setProviderMode(
    businessId: string,
    actorId: string,
    providerKey: string,
    mode: ConnectorExecutionMode,
    nowMs?: number,
  ): Promise<ConnectorHubPolicy> {
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      typeof providerKey !== 'string' ||
      FORBIDDEN_KEYS.has(providerKey) ||
      !BLUEPRINT_MAP.has(providerKey)
    ) {
      throw new BadRequestException(
        `Unknown connector provider "${truncateReflected(providerKey)}"`,
      );
    }
    if (mode !== 'SANDBOX' && mode !== 'LIVE') {
      throw new BadRequestException('mode must be "SANDBOX" or "LIVE"');
    }

    const blueprint = BLUEPRINT_MAP.get(providerKey)!;
    if (mode === 'SANDBOX' && !blueprint.sandboxSupported) {
      throw new BadRequestException(
        `Provider "${blueprint.providerKey}" does not support SANDBOX mode`,
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const existingPolicy = parseStoredPolicy(business.metaData);

      // Evaluate LIVE promotion strictly INSIDE the locked transaction (closes TOCTOU)
      if (mode === 'LIVE') {
        let rows: Array<Record<string, unknown>>;
        if (blueprint.storageSource === 'social') {
          const socialClient =
            (tx as unknown as {
              socialConnection?: PrismaService['client']['socialConnection'];
            }).socialConnection ?? this.prisma.client.socialConnection;
          const allSocial = (await socialClient.findMany({
            where: { businessId },
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          })) as unknown as Array<Record<string, unknown>>;
          rows = this.collectRowsForBlueprint(blueprint, [], allSocial);
        } else {
          const integrationClient =
            (tx as unknown as {
              integrationConnection?: PrismaService['client']['integrationConnection'];
            }).integrationConnection ?? this.prisma.client.integrationConnection;
          const allIntegration = (await integrationClient.findMany({
            where: { businessId },
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          })) as unknown as Array<Record<string, unknown>>;
          rows = this.collectRowsForBlueprint(blueprint, allIntegration, []);
        }

        const evaluated = this.evaluateProviderEntries(
          blueprint,
          existingPolicy,
          resolvedNow,
          rows,
        ).entry;

        if (!evaluated.canPromoteToLive) {
          throw new BadRequestException(
            `Cannot promote "${blueprint.providerKey}" to LIVE mode: ${evaluated.liveBlockReasons.join('; ')}`,
          );
        }
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        providerModes: {
          ...existingPolicy.providerModes,
          [providerKey]: mode,
        },
        updatedAt: new Date(resolvedNow).toISOString(),
        updatedBy: cleanActor,
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            connectorHubPolicy: nextPolicy,
          } as never,
        },
      });

      return nextPolicy;
    });
  }

  async updateBrandMediaGuardrails(
    businessId: string,
    actorId: string,
    input: UpdateBrandMediaGuardrailsInput,
    nowMs?: number,
  ): Promise<ConnectorHubPolicy> {
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Brand media guardrails payload must be an object');
    }
    if (
      input.proactiveRefreshLeadMinutes === undefined &&
      input.prohibitedClaims === undefined &&
      input.brandPaletteHexes === undefined &&
      input.enforceBrandPalette === undefined
    ) {
      throw new BadRequestException(
        'At least one brand media guardrail field must be provided',
      );
    }

    let cleanedLeadMinutes: number | undefined;
    if (input.proactiveRefreshLeadMinutes !== undefined) {
      const v = input.proactiveRefreshLeadMinutes;
      if (
        typeof v !== 'number' ||
        !Number.isInteger(v) ||
        v < MIN_REFRESH_LEAD_MINUTES ||
        v > MAX_REFRESH_LEAD_MINUTES
      ) {
        throw new BadRequestException(
          `proactiveRefreshLeadMinutes must be an integer between ${MIN_REFRESH_LEAD_MINUTES} and ${MAX_REFRESH_LEAD_MINUTES}`,
        );
      }
      cleanedLeadMinutes = v;
    }

    let cleanedClaims: string[] | undefined;
    if (input.prohibitedClaims !== undefined) {
      if (
        !Array.isArray(input.prohibitedClaims) ||
        input.prohibitedClaims.length > 100 ||
        !input.prohibitedClaims.every(
          (c) =>
            typeof c === 'string' &&
            normalizeClaimText(c).spaced.length > 0 &&
            c.length <= 200,
        )
      ) {
        throw new BadRequestException(
          'prohibitedClaims must be an array of up to 100 non-empty strings (<= 200 chars)',
        );
      }
      cleanedClaims = input.prohibitedClaims.map((c) => c.trim());
    }

    let cleanedPalette: string[] | undefined;
    if (input.brandPaletteHexes !== undefined) {
      if (
        !Array.isArray(input.brandPaletteHexes) ||
        input.brandPaletteHexes.length > MAX_PALETTE_COLORS ||
        !input.brandPaletteHexes.every(
          (c) => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()),
        )
      ) {
        throw new BadRequestException(
          `brandPaletteHexes must be an array of up to ${MAX_PALETTE_COLORS} valid #RRGGBB hex colors`,
        );
      }
      cleanedPalette = input.brandPaletteHexes.map((c) => c.trim().toUpperCase());
    }

    let cleanedEnforcePalette: boolean | undefined;
    if (input.enforceBrandPalette !== undefined) {
      if (typeof input.enforceBrandPalette !== 'boolean') {
        throw new BadRequestException('enforceBrandPalette must be a boolean');
      }
      cleanedEnforcePalette = input.enforceBrandPalette;
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const existingPolicy = parseStoredPolicy(business.metaData);
      const nextPalette =
        cleanedPalette ?? existingPolicy.brandMediaGuardrails.brandPaletteHexes;
      const nextEnforcePalette =
        cleanedEnforcePalette ??
        existingPolicy.brandMediaGuardrails.enforceBrandPalette;

      if (nextEnforcePalette && nextPalette.length === 0) {
        throw new BadRequestException(
          'enforceBrandPalette=true requires at least one valid brandPaletteHexes color',
        );
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        proactiveRefreshLeadMinutes:
          cleanedLeadMinutes ?? existingPolicy.proactiveRefreshLeadMinutes,
        brandMediaGuardrails: {
          prohibitedClaims:
            cleanedClaims ?? existingPolicy.brandMediaGuardrails.prohibitedClaims,
          brandPaletteHexes: nextPalette,
          enforceBrandPalette: nextEnforcePalette,
        },
        updatedAt: new Date(resolvedNow).toISOString(),
        updatedBy: cleanActor,
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            connectorHubPolicy: nextPolicy,
          } as never,
        },
      });

      return nextPolicy;
    });
  }

  async planProactiveTokenRefresh(
    businessId: string,
    nowMs?: number,
  ): Promise<ConnectorRefreshPlan> {
    const resolvedNow = this.resolveNowMs(nowMs);
    const [policy, integrationRows, socialRows] = await Promise.all([
      this.getPolicy(businessId),
      this.prisma.client.integrationConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);

    const integrationList = integrationRows as unknown as Array<Record<string, unknown>>;
    const socialList = socialRows as unknown as Array<Record<string, unknown>>;

    const items: ConnectorRefreshPlanItem[] = [];
    for (const bp of CONNECTOR_PROVIDER_BLUEPRINTS) {
      const rows = this.collectRowsForBlueprint(bp, integrationList, socialList);
      const evaluated = this.evaluateProviderEntries(bp, policy, resolvedNow, rows);
      for (const single of evaluated.evaluatedRows) {
        if (single.connectionId && single.refreshPriority !== 'none') {
          items.push({
            providerKey: bp.providerKey,
            connectionId: single.connectionId,
            storageSource: bp.storageSource,
            priority: single.refreshPriority,
            tokenHealth: single.tokenHealth,
            tokenExpiresAt: single.tokenExpiresAt,
            minutesRemaining: single.minutesRemaining,
            hasRefreshToken: single.hasRefreshToken,
            recommendedAction:
              single.refreshPriority === 'reconnect_required'
                ? 'reconnect_oauth'
                : 'auto_refresh',
          });
        }
      }
    }

    const rank: Record<ConnectorRefreshPlanItem['priority'], number> = {
      urgent: 0,
      scheduled: 1,
      reconnect_required: 2,
    };

    items.sort((a, b) => {
      if (rank[a.priority] !== rank[b.priority]) {
        return rank[a.priority] - rank[b.priority];
      }
      const aMin = a.minutesRemaining ?? Number.POSITIVE_INFINITY;
      const bMin = b.minutesRemaining ?? Number.POSITIVE_INFINITY;
      if (aMin !== bMin) return aMin - bMin;
      const keyCmp = compareAscii(a.providerKey, b.providerKey);
      if (keyCmp !== 0) return keyCmp;
      return compareAscii(a.connectionId, b.connectionId);
    });

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      leadMinutes: policy.proactiveRefreshLeadMinutes,
      items,
    };
  }

  async validateMediaBridgeAsset(
    businessId: string,
    input: MediaBridgeValidationInput,
  ): Promise<MediaBridgeValidationResult> {
    return this.mediaBridgeDelegate.validateMediaBridgeAsset(businessId, input);
  }
}
