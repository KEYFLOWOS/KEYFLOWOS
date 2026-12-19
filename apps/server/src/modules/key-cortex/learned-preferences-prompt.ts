/**
 * Wire 1 & Wire 3 shared prompt-enrichment helpers (zero circular module deps).
 *
 * Reads strictly tenant-scoped `ValueConstraint` rows (`compounding_approved`
 * and high-confidence `implicit_*`, excluding `compounding_dismissed`) and
 * formats a bounded `=== LEARNED BUSINESS PREFERENCES ===` block for live KEY
 * system prompts (both Cortex pipeline and Flow chat orchestrator).
 */
import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');

import { selectThompsonVariant } from './implicit-signal-learning';

export interface LearnedPreferenceRow {
  valueKey: string;
  weight: number;
  evidenceCount: number;
  source: string;
  examples?: unknown;
}

export interface SelectedPromptVariant {
  id: string;
  variantKey: string;
  promptTemplate: string;
}

const MIN_PROMPT_WEIGHT = 0.55;
const MAX_PROMPT_PREFERENCES = 12;

function extractRuleSummary(row: LearnedPreferenceRow): string {
  if (Array.isArray(row.examples) && row.examples.length > 0 && typeof row.examples[0] === 'string') {
    const first = row.examples[0].trim().slice(0, 220);
    if (first.length > 0) return first;
  }
  return row.valueKey.replace(/[:_]/g, ' ');
}

export function formatLearnedPreferencesBlock(rows: LearnedPreferenceRow[]): string {
  const active = rows
    .filter(
      (r) =>
        r.source !== 'compounding_dismissed' &&
        typeof r.weight === 'number' &&
        r.weight >= MIN_PROMPT_WEIGHT,
    )
    .sort((a, b) => {
      const aApproved = a.source === 'compounding_approved' ? 1 : 0;
      const bApproved = b.source === 'compounding_approved' ? 1 : 0;
      if (bApproved !== aApproved) return bApproved - aApproved;
      if (b.weight !== a.weight) return b.weight - a.weight;
      return b.evidenceCount - a.evidenceCount;
    })
    .slice(0, MAX_PROMPT_PREFERENCES);

  if (active.length === 0) return '';

  const lines = active.map((r) => {
    const tag = r.source === 'compounding_approved' ? '[APPROVED]' : '[LEARNED]';
    return `- ${tag} ${extractRuleSummary(r)} (confidence ${Math.round(r.weight * 100)}%, ${r.evidenceCount}×)`;
  });

  return [
    '=== LEARNED BUSINESS PREFERENCES ===',
    'Apply these business-specific defaults learned from past edits, corrections, and approvals unless the user explicitly overrides them in this turn:',
    ...lines,
    '====================================',
  ].join('\n');
}

export async function loadLearnedPreferencesBlock(
  prismaClient: any,
  businessId?: string | null,
): Promise<string> {
  if (!businessId || !prismaClient?.valueConstraint?.findMany) return '';
  try {
    const rows: LearnedPreferenceRow[] = await prismaClient.valueConstraint.findMany({
      where: {
        businessId,
        weight: { gte: MIN_PROMPT_WEIGHT },
        source: { not: 'compounding_dismissed' },
      },
      orderBy: [{ weight: 'desc' }, { evidenceCount: 'desc' }],
      take: MAX_PROMPT_PREFERENCES,
      select: {
        valueKey: true,
        weight: true,
        evidenceCount: true,
        source: true,
        examples: true,
      },
    });
    return formatLearnedPreferencesBlock(rows);
  } catch (__nfErr) { __kfNfLogger.warn(`[learned-preferences-prompt] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return '';
  }
}

export async function selectActivePromptVariantForBusiness(
  prismaClient: any,
  businessId?: string | null,
  family = 'standard',
  rng: () => number = Math.random,
): Promise<SelectedPromptVariant | null> {
  if (!businessId || !prismaClient?.promptVariant?.findMany) return null;
  try {
    const variants = await prismaClient.promptVariant.findMany({
      where: {
        businessId,
        enabled: true,
        OR: [{ variantKey: family }, { variantKey: { startsWith: `${family}:` } }],
      },
    });
    if (!Array.isArray(variants) || variants.length === 0) return null;
    const chosen = selectThompsonVariant(variants, rng);
    if (!chosen) return null;
    return {
      id: chosen.id,
      variantKey: chosen.variantKey,
      promptTemplate: chosen.promptTemplate,
    };
  } catch (__nfErr) { __kfNfLogger.warn(`[learned-preferences-prompt] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
}
