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
import { formatSkillsVaultSummary } from '../../core/ai/skills-vault.loader';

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

/**
 * Wave D3 — Compact, strictly privacy-safe KEY Operational Pulse block.
 * Reads ONLY non-financial metadata (top 3 active AiGoal titles, pending proposal count,
 * and cached local `.agents/skills` vault summary) so KEY is aware of its active goals,
 * approval queue depth, and installed skills on every live authenticated turn.
 */
interface OperationalPulsePrismaLike {
  aiGoal?: {
    findMany?: (args: unknown) => Promise<Array<{ title: string; priority?: number }>>;
  };
  keyActionProposal?: {
    count?: (args: unknown) => Promise<number>;
  };
}

export async function loadKeyOperationalPulseBlock(
  prismaClient: OperationalPulsePrismaLike | null | undefined,
  businessId?: string | null,
): Promise<string> {
  if (!businessId) return '';
  const pulseLines: string[] = [];

  try {
    if (typeof prismaClient?.aiGoal?.findMany === 'function') {
      const goals = await prismaClient.aiGoal.findMany({
        where: { businessId, status: { in: ['ACTIVE', 'PLANNED', 'IN_PROGRESS'] } },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        take: 3,
        select: { title: true, priority: true },
      });
      if (Array.isArray(goals) && goals.length > 0) {
        pulseLines.push(
          `- Active business goals: ${goals.map((g) => g.title.trim().slice(0, 90)).join(' | ')}`,
        );
      }
    }
  } catch {
    // non-fatal
  }

  try {
    if (typeof prismaClient?.keyActionProposal?.count === 'function') {
      const pendingCount = await prismaClient.keyActionProposal.count({
        where: { businessId, status: 'PENDING' },
      });
      if (typeof pendingCount === 'number' && pendingCount > 0) {
        pulseLines.push(
          `- Pending action approvals awaiting review: ${pendingCount} (surface when relevant; never auto-execute without approval)`,
        );
      }
    }
  } catch {
    // non-fatal
  }

  const skillsSummary = formatSkillsVaultSummary();
  if (skillsSummary) {
    pulseLines.push(`- ${skillsSummary}`);
  }

  if (pulseLines.length === 0) return '';
  return [
    '=== KEY LIVE OPERATIONAL PULSE ===',
    ...pulseLines,
    '==================================',
  ].join('\n');
}

export async function loadLearnedPreferencesBlock(
  prismaClient: any,
  businessId?: string | null,
): Promise<string> {
  if (!businessId) return '';
  const sections: string[] = [];

  if (prismaClient?.valueConstraint?.findMany) {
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
      const prefBlock = formatLearnedPreferencesBlock(rows);
      if (prefBlock) sections.push(prefBlock);
    } catch (__nfErr) {
      __kfNfLogger.warn(`[learned-preferences-prompt] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    }
  }

  // Only append live operational pulse when at least one operational Prisma delegate exists
  // (preserves minimal test mocks that only stub `valueConstraint`).
  if (
    typeof prismaClient?.aiGoal?.findMany === 'function' ||
    typeof prismaClient?.keyActionProposal?.count === 'function'
  ) {
    const pulse = await loadKeyOperationalPulseBlock(prismaClient, businessId);
    if (pulse) sections.push(pulse);
  }

  return sections.join('\n\n');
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
