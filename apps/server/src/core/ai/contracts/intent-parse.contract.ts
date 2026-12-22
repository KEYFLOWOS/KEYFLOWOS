import { z } from 'zod';

/**
 * RR-AI-CONTRACT-ZOD-FIRST (D-261, D-262): Single Zod source of truth for the
 * `intent_parse` AI output contract. Derives:
 *   1. The TypeScript type (`IntentParseContract = z.infer<typeof IntentParseSchema>`),
 *   2. Runtime validation (`validateIntentParseContract`), and
 *   3. The `parse_intent` function-tool JSON Schema (`zodToToolParameters`).
 */
export const INTENT_PARSE_URGENCIES = ['low', 'normal', 'high', 'critical'] as const;

export const INTENT_PARSE_MODULES = [
  'crm',
  'commerce',
  'bookings',
  'marketing',
  'social',
  'content',
  'projects',
  'expenses',
  'automations',
  'storefront',
  'seo',
  'documents',
  'community',
  'marketplace',
  'store',
  'finance',
] as const;

export type IntentParseModule = (typeof INTENT_PARSE_MODULES)[number];

export const IntentActionCandidateSchema = z.object({
  toolName: z.string().describe('The tool name from the available tool registry'),
  description: z.string().describe('What this action would do in this context'),
  confidence: z.number().describe('Confidence this action is needed (0-1)'),
  riskTier: z.number().describe('Risk level 1-4'),
});

export const IntentParseSchema = z.object({
  objective: z.string().describe('Clear, specific statement of what the user wants to accomplish'),
  urgency: z
    .enum(INTENT_PARSE_URGENCIES)
    .describe('How urgent this request is based on language and business context'),
  scope: z
    .array(z.string())
    .describe('Business areas affected (e.g. "client relationships", "cash flow", "marketing reach")'),
  modules: z
    .array(z.enum(INTENT_PARSE_MODULES))
    .describe('KeyFlowOS modules involved'),
  missingInfo: z
    .array(z.string())
    .describe('Information needed to fully execute this request that the user did not provide'),
  actionCandidates: z.array(IntentActionCandidateSchema),
  clarificationNeeded: z
    .boolean()
    .describe('Whether additional info is needed before planning'),
  clarificationQuestion: z
    .string()
    .optional()
    .describe('If clarification needed, the question to ask'),
});

export type IntentParseContract = z.infer<typeof IntentParseSchema>;

/**
 * Formats a Zod issue path as dot/bracket notation (`modules[0]`,
 * `actionCandidates[0].toolName`, `clarificationNeeded`).
 */
export function formatZodIssuePath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      out += `[${segment}]`;
    } else {
      const key = String(segment);
      out += out ? `.${key}` : key;
    }
  }
  return out || '$';
}

export function validateIntentParseContract(data: unknown): { valid: boolean; errors: string[] } {
  const parsed = IntentParseSchema.safeParse(data);
  if (parsed.success) {
    return { valid: true, errors: [] };
  }
  return {
    valid: false,
    errors: parsed.error.issues.map(
      (issue) => `${formatZodIssuePath(issue.path)}: ${issue.message}`,
    ),
  };
}

/**
 * Projects a Zod object schema into OpenAI/Anthropic function-tool JSON Schema
 * parameters using Zod's built-in `z.toJSONSchema` (stripping the `$schema`
 * meta-field that tool parameter definitions omit).
 */
export function zodToToolParameters(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  const { $schema: _omit, ...parameters } = jsonSchema;
  return parameters;
}
