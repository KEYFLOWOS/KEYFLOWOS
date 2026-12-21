/**
 * One model-selection seam & shrink-only model-id literal ratchet (RR-MODEL-SELECTION-ONE-SEAM).
 *
 * Enforces two invariants across `apps/server/src`:
 *   1. The dead `KeyCortexProviderSelectionService` router is gone and never re-introduced.
 *   2. Provider model-id string literals outside the canonical gateway/pricing/lifecycle files
 *      (`model-gateway.service.ts`, `llm-cost.service.ts`, `model-lifecycle-catalog.ts`) are
 *      confined to the checked-in shrink-only allow-list (`MODEL_ID_LITERAL_ALLOWLIST`). Adding a
 *      new feature->model literal anywhere else fails the build; migrating a feature to a gateway
 *      task category shrinks the list.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SERVER_SRC_DIR = join(__dirname, '..', '..');

/** Canonical files permitted to hold provider model-id literals directly. */
const CANONICAL_MODEL_SEAM_FILES = new Set([
  'modules/ai/model-gateway.service.ts',
  'modules/ai/llm-cost.service.ts',
  'modules/ai/model-lifecycle-catalog.ts',
  'modules/ai/deterministic-complexity-router.ts',
]);

/** Matches provider model-id string literals in TypeScript source. */
export const PROVIDER_MODEL_LITERAL_RE =
  /['"`](?:gpt-4o(?:-[a-z0-9.-]+)?|gpt-4\.1(?:-[a-z0-9.-]+)?|gpt-5(?:-[a-z0-9.-]+)?|claude-3(?:-[a-z0-9.-]+)+|claude-(?:sonnet|haiku|opus)-4(?:-[a-z0-9.-]+)*|gemini-[12](?:\.[0-9]+)?-[a-z0-9.-]+|grok-[234](?:-[a-z0-9.-]+)*|moonshot-v1-[a-z0-9.-]+|llama-3(?:\.[0-9]+)?-[a-z0-9.-]+)['"`]/;

/**
 * Shrink-only allow-list of existing non-test files outside the canonical gateway seam that still
 * hold a provider model-id literal (measured after deleting key-cortex-provider-selection.service.ts).
 * Entries may be removed as features migrate to gateway task categories, never added.
 */
export const MODEL_ID_LITERAL_ALLOWLIST = new Set<string>([
  'modules/ai/ai-usage.service.ts',
  'modules/ai/delegates/business-matching-analytics.delegate.ts',
  'modules/ai/delegates/business-matching-outreach.delegate.ts',
  'modules/autopilot/autopilot-ai.service.ts',
  'modules/commerce/commerce-vision.service.ts',
  'modules/crm/crm-import.service.ts',
  'modules/crm/delegates/crm-actions-ai-completion.delegate.ts',
  'modules/documents/documents.service.ts',
  'modules/key-cortex/delegates/flow-studio-runtime.delegate.ts',
  'modules/key-cortex/delegates/key-cortex-insight-reports.delegate.ts',
  'modules/key-cortex/key-cortex-command.service.ts',
  'modules/key-cortex/key-cortex-flow-studio.service.ts',
  'modules/key-cortex/key-cortex-learning.service.ts',
  'modules/key-cortex/key-cortex-legacy-insight.service.ts',
  'modules/key-cortex/key-cortex-sandbox.service.ts',
  'modules/key-cortex/key-cortex-suggestion.service.ts',
  'modules/key-cortex/watchers/sentiment-watcher.service.ts',
  'modules/keyflow-command/keyflow-voice.service.ts',
  'modules/momentum/client-momentum.service.ts',
  'modules/momentum/momentum-ai.service.ts',
  'modules/site/site.service.ts',
  'modules/voice/openai-voice.provider.ts',
]);

function walkProductionTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      walkProductionTsFiles(full, acc);
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

export function scanSourceForUnlistedModelLiterals(
  files: ReadonlyArray<{ relPath: string; source: string }>,
  allowlist: ReadonlySet<string> = MODEL_ID_LITERAL_ALLOWLIST,
): Array<{ relPath: string; match: string }> {
  const violations: Array<{ relPath: string; match: string }> = [];
  for (const { relPath, source } of files) {
    if (CANONICAL_MODEL_SEAM_FILES.has(relPath)) continue;
    const hit = source.match(PROVIDER_MODEL_LITERAL_RE);
    if (hit && !allowlist.has(relPath)) {
      violations.push({ relPath, match: hit[0] });
    }
  }
  return violations;
}

describe('model-id literal census & single routing seam (RR-MODEL-SELECTION-ONE-SEAM)', () => {
  it('dead KeyCortexProviderSelectionService file and references are completely removed from apps/server/src', () => {
    expect(
      existsSync(join(SERVER_SRC_DIR, 'modules/key-cortex/key-cortex-provider-selection.service.ts')),
    ).toBe(false);

    const allFiles = walkProductionTsFiles(SERVER_SRC_DIR);
    const staleRefs = allFiles
      .filter((f) => readFileSync(f, 'utf8').includes('KeyCortexProviderSelectionService'))
      .map((f) => relative(SERVER_SRC_DIR, f).split(sep).join('/'));
    expect(staleRefs).toEqual([]);
  });

  it('every non-test file outside the gateway seam holding a model-id literal is in the shrink-only allow-list', () => {
    const files = walkProductionTsFiles(SERVER_SRC_DIR).map((full) => ({
      relPath: relative(SERVER_SRC_DIR, full).split(sep).join('/'),
      source: readFileSync(full, 'utf8'),
    }));

    // Non-vacuous control: the scanner finds the allow-listed files
    const matchedFiles = files
      .filter((f) => !CANONICAL_MODEL_SEAM_FILES.has(f.relPath) && PROVIDER_MODEL_LITERAL_RE.test(f.source))
      .map((f) => f.relPath)
      .sort();
    expect(matchedFiles.length).toBeGreaterThan(0);

    const unlisted = scanSourceForUnlistedModelLiterals(files);
    expect(
      unlisted,
      'New provider model-id literals outside model-gateway.service.ts must route through gateway task categories instead of hard-coding model ids',
    ).toEqual([]);
  });

  it('negative control: unlisted file adding gpt-4o, claude-3-5-sonnet-20241022, or llama-3.1-70b fails the census', () => {
    const synthetic = [
      { relPath: 'modules/crm/new-feature.service.ts', source: "const model = 'gpt-4o';" },
      {
        relPath: 'modules/key-cortex/key-cortex-provider-selection.service.ts',
        source: "const map = { anthropic: 'claude-3-5-sonnet-20241022', opensource: 'llama-3.1-70b' };",
      },
    ];
    const violations = scanSourceForUnlistedModelLiterals(synthetic);
    expect(violations).toEqual([
      { relPath: 'modules/crm/new-feature.service.ts', match: "'gpt-4o'" },
      {
        relPath: 'modules/key-cortex/key-cortex-provider-selection.service.ts',
        match: "'claude-3-5-sonnet-20241022'",
      },
    ]);
  });
});
