import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import type { Logger } from '@nestjs/common';
import { logNonFatalError } from '../../core/observability/non-fatal-error';
import type { PrismaService } from '../../core/prisma/prisma.service';
import {
  BUDGET_NEAR_LIMIT_THRESHOLD,
  type AiMode,
  type AiPreferences,
  type AiProvider,
  type BudgetCaps,
  type BudgetStatus,
  type ModelStrategy,
  type ProviderBudgetStatus,
  type TaskCategory,
} from './model-gateway.types';

const ENCRYPTION_ALGORITHM = 'aes-256-gcm';

export function encryptGatewaySecret(plaintext: string, encryptionKey: Buffer): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, encryptionKey, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decryptGatewaySecret(ciphertext: string, encryptionKey: Buffer): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) return '';
  const [ivHex, authTagHex, encryptedHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, encryptionKey, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

export function safeDecryptGatewaySecret(value: string, encryptionKey: Buffer): string {
  if (!value || !value.includes(':')) return value;
  try {
    return decryptGatewaySecret(value, encryptionKey);
  } catch (__nfErr) {
    logNonFatalError('model-gateway.service', __nfErr);
    return value;
  }
}

export function byokKeyForProvider(provider: AiProvider, preferences: AiPreferences): string | undefined {
  switch (provider) {
    case 'openai': return preferences.byokOpenai;
    case 'anthropic': return preferences.byokAnthropic;
    case 'xai': return preferences.byokXai;
    case 'kimi': return preferences.byokKimi;
    case 'google': return preferences.byokGoogle;
    case 'native': return preferences.byokNative;
    default: return undefined;
  }
}

export function hasBudgetCaps(caps?: BudgetCaps): boolean {
  if (!caps) return false;
  return !!(
    caps.monthlyOverall ||
    caps.monthlyOpenai ||
    caps.monthlyAnthropic ||
    caps.monthlyXai ||
    caps.monthlyKimi
  );
}

export function getProviderBudgetCap(provider: AiProvider, caps?: BudgetCaps): number | undefined {
  if (!caps) return undefined;
  switch (provider) {
    case 'openai': return caps.monthlyOpenai;
    case 'anthropic': return caps.monthlyAnthropic;
    case 'xai': return caps.monthlyXai;
    case 'kimi': return caps.monthlyKimi;
    default: return undefined;
  }
}

export function filterCandidatesByBudget(
  candidates: Array<{ provider: AiProvider; model: string }>,
  budgetCaps: BudgetCaps | undefined,
  spendByProvider: Record<string, number> | undefined,
  totalSpend: number | undefined,
  logger: Logger,
): Array<{ provider: AiProvider; model: string }> {
  if (!budgetCaps || !hasBudgetCaps(budgetCaps) || !spendByProvider) {
    return candidates;
  }

  if (budgetCaps.monthlyOverall && totalSpend !== undefined && totalSpend >= budgetCaps.monthlyOverall) {
    logger.warn(
      `Overall monthly budget cap ($${budgetCaps.monthlyOverall}) reached. Total spend: $${totalSpend.toFixed(4)}`,
    );
    return [];
  }

  return candidates.filter((candidate) => {
    const providerCap = getProviderBudgetCap(candidate.provider, budgetCaps);
    if (providerCap === undefined) return true;
    const providerSpend = spendByProvider[candidate.provider] || 0;
    if (providerSpend >= providerCap) {
      logger.warn(
        `Provider ${candidate.provider} over budget cap ($${providerCap}). Spend: $${providerSpend.toFixed(4)}`,
      );
      return false;
    }
    return true;
  });
}

export async function fetchCurrentMonthSpend(
  prisma: PrismaService,
  businessId: string,
): Promise<{ total: number; byProvider: Record<string, number> }> {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [totalAgg, byProviderRaw] = await Promise.all([
    prisma.client.aiUsageLog.aggregate({
      where: { businessId, createdAt: { gte: startOfMonth } },
      _sum: { estimatedCost: true },
    }),
    (prisma.client.aiUsageLog.groupBy as any)({
      by: ['provider'],
      where: { businessId, createdAt: { gte: startOfMonth } },
      _sum: { estimatedCost: true },
    }),
  ]);

  const byProvider: Record<string, number> = {};
  for (const row of byProviderRaw as any[]) {
    byProvider[row.provider] = Number(row._sum?.estimatedCost ?? 0);
  }

  return {
    total: Number(totalAgg._sum.estimatedCost ?? 0),
    byProvider,
  };
}

export async function buildBudgetStatus(
  prisma: PrismaService,
  businessId: string,
  budgetCaps: BudgetCaps | undefined,
  spend: { total: number; byProvider: Record<string, number> },
): Promise<BudgetStatus> {
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const unpricedCalls = await prisma.client.aiUsageLog.count({
    where: {
      businessId,
      createdAt: { gte: periodStart },
      metadata: { path: ['costStatus'], equals: 'unpriced_estimate' },
    },
  });
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const overallCap = budgetCaps?.monthlyOverall ?? null;
  const overallUtilization = overallCap ? (spend.total / overallCap) * 100 : null;

  const byProvider: ProviderBudgetStatus[] = (['openai', 'anthropic', 'xai', 'kimi'] as AiProvider[]).map(
    (provider) => {
      const cap = getProviderBudgetCap(provider, budgetCaps) ?? null;
      const providerSpend = spend.byProvider[provider] || 0;
      const remaining = cap !== null ? Math.max(0, cap - providerSpend) : null;
      const utilizationPct = cap !== null && cap > 0 ? (providerSpend / cap) * 100 : null;

      return {
        provider,
        budgetCap: cap,
        spent: Math.round(providerSpend * 10000) / 10000,
        remaining: remaining !== null ? Math.round(remaining * 10000) / 10000 : null,
        utilizationPct: utilizationPct !== null ? Math.round(utilizationPct * 100) / 100 : null,
        isOverBudget: cap !== null && providerSpend >= cap,
        isNearLimit: cap !== null && utilizationPct !== null && utilizationPct >= BUDGET_NEAR_LIMIT_THRESHOLD * 100,
      };
    },
  );

  return {
    overall: {
      budgetCap: overallCap,
      spent: Math.round(spend.total * 10000) / 10000,
      remaining: overallCap !== null ? Math.round(Math.max(0, overallCap - spend.total) * 10000) / 10000 : null,
      utilizationPct: overallUtilization !== null ? Math.round(overallUtilization * 100) / 100 : null,
      isOverBudget: overallCap !== null && spend.total >= overallCap,
      isNearLimit:
        overallCap !== null &&
        overallUtilization !== null &&
        overallUtilization >= BUDGET_NEAR_LIMIT_THRESHOLD * 100,
    },
    byProvider,
    unpricedCalls,
    periodStart,
    periodEnd,
  };
}

export function mergeRoutingTableWithDefaults(
  defaults: Record<AiMode, Record<TaskCategory, ModelStrategy>>,
  stored: Record<string, Record<string, ModelStrategy>>,
  resolveProvider: (provider: AiProvider, context: string) => AiProvider,
): Record<AiMode, Record<TaskCategory, ModelStrategy>> {
  const result = structuredClone(defaults);
  for (const mode of Object.keys(stored) as AiMode[]) {
    if (!result[mode]) continue;
    for (const task of Object.keys(stored[mode]) as TaskCategory[]) {
      const entry = stored[mode][task];
      if (entry?.primary) {
        result[mode][task] = {
          primary: {
            ...entry.primary,
            provider: resolveProvider(entry.primary.provider, 'routing_table'),
          },
          fallbacks: (entry.fallbacks ?? []).map((fb) => ({
            ...fb,
            provider: resolveProvider(fb.provider, 'routing_table'),
          })),
        };
      }
    }
  }
  return result;
}
