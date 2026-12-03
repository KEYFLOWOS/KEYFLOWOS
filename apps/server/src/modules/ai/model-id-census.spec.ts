/**
 * RR-MODEL-SELECTION-ONE-SEAM (P441): Shrink-only model-id census and single
 * model-selection seam guard.
 *
 * Contract:
 *   1. Dead `KeyCortexProviderSelectionService` is deleted and zero source
 *      references remain under `apps/server/src`.
 *   2. Every non-test `.ts` file under `apps/server/src` (outside the single
 *      gateway/pricing/lifecycle seam: `model-gateway.service.ts`,
 *      `llm-cost.service.ts`, `model-lifecycle-catalog.ts`) that contains a
 *      provider model-id literal must belong to the checked-in shrink-only
 *      allow-list. New feature -> model literals fail the build.
 *   3. Negative control: scanning a synthetic source containing `'gpt-4o'` at
 *      an unlisted path is caught by the census helper.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SERVER_SRC_ROOT = join(__dirname, '..', '..');

const SINGLE_SEAM_FILES = new Set([
  'modules/ai/model-gateway.service.ts',
  'modules/ai/llm-cost.service.ts',
  'modules/ai/model-lifecycle-catalog.ts',
]);

/**
 * Shrink-only allow-list of pre-existing non-test files outside the single
 * gateway seam that still contain a provider model-id literal.
 * Later slices migrate these to gateway task categories and shrink this list;
 * no new path may be added.
 */
export const MODEL_ID_LITERAL_ALLOWLIST: readonly string[] = Object.freeze([
  'modules/ai/ai-usage.service.ts',
  'modules/ai/business-matching.service.ts',
  'modules/autopilot/autopilot-ai.service.ts',
  'modules/commerce/commerce-vision.service.ts',
  'modules/crm/crm-actions.service.ts',
  'modules/crm/crm-import.service.ts',
  'modules/documents/documents.service.ts',
  'modules/key-cortex/key-cortex-command.service.ts',
  'modules/key-cortex/key-cortex-flow-studio.service.ts',
  'modules/key-cortex/key-cortex-insight.service.ts',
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

const MODEL_ID_LITERAL_RE =
  /['"`](gpt-4o(?:-mini)?(?:-tts)?|gpt-6(?:\.2-(?:astra|sol)|-luna)|claude-3-5-(?:sonnet|haiku)-[0-9]+|claude-(?:opus|sonnet|haiku)-5-5|gemini-(?:2\.(?:0|5)-(?:flash|pro)|3\.(?:8-flash|5-flash-lite))|grok-(?:2(?:-mini)?|4\.(?:3|7))|moonshot-v1-(?:8k|32k|128k)|kimi-k3(?:\.1-pro)?|llama-3\.1-70b)['"`]/;

function walkNonTestSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      out.push(...walkNonTestSourceFiles(full));
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

export function findDisallowedModelIdLiterals(
  entries: ReadonlyArray<{ relPath: string; content: string }>,
  allowlist: readonly string[] = MODEL_ID_LITERAL_ALLOWLIST,
): string[] {
  const allowed = new Set(allowlist);
  const violations: string[] = [];
  for (const { relPath, content } of entries) {
    const normalized = relPath.replace(/\\/g, '/');
    if (SINGLE_SEAM_FILES.has(normalized)) continue;
    if (MODEL_ID_LITERAL_RE.test(content) && !allowed.has(normalized)) {
      violations.push(normalized);
    }
  }
  return violations.sort();
}

describe('RR-MODEL-SELECTION-ONE-SEAM (P441) — model-id census & single selection seam', () => {
  it('[MIC-01] deletes dead KeyCortexProviderSelectionService and leaves zero source references to it or unused resolveCanonicalModelSelection', () => {
    const deadServicePath = join(
      SERVER_SRC_ROOT,
      'modules/key-cortex/key-cortex-provider-selection.service.ts',
    );
    expect(existsSync(deadServicePath)).toBe(false);

    const files = walkNonTestSourceFiles(SERVER_SRC_ROOT);
    const providerSelectionRefs: string[] = [];
    const canonicalSelectionRefs: string[] = [];
    for (const full of files) {
      const rel = relative(SERVER_SRC_ROOT, full).replace(/\\/g, '/');
      const content = readFileSync(full, 'utf8');
      if (content.includes('KeyCortexProviderSelectionService')) {
        providerSelectionRefs.push(rel);
      }
      if (content.includes('resolveCanonicalModelSelection')) {
        canonicalSelectionRefs.push(rel);
      }
    }

    expect(providerSelectionRefs).toEqual([]);
    expect(canonicalSelectionRefs).toEqual([]);
  });

  it('[MIC-02] shrink-only ratchet: every non-test server source file containing a provider model-id literal is in the checked-in allow-list', () => {
    const files = walkNonTestSourceFiles(SERVER_SRC_ROOT);
    const scanned = files.map((full) => ({
      relPath: relative(SERVER_SRC_ROOT, full).replace(/\\/g, '/'),
      content: readFileSync(full, 'utf8'),
    }));

    const violations = findDisallowedModelIdLiterals(scanned);
    expect(
      violations,
      'New provider model-id literals outside ModelGatewayService are forbidden; route via taskCategory instead',
    ).toEqual([]);
  });

  it('[MIC-03] negative control: census helper rejects a fixture file introducing a model-id literal outside the allow-list', () => {
    const violations = findDisallowedModelIdLiterals([
      {
        relPath: 'modules/example/new-feature.service.ts',
        content: `const model = 'gpt-4o';\n`,
      },
      {
        relPath: 'modules/example/clean-feature.service.ts',
        content: `const taskCategory = 'reasoning';\n`,
      },
    ]);
    expect(violations).toEqual(['modules/example/new-feature.service.ts']);
  });
});
