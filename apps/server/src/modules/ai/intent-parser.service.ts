import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { FLOW_TOOLS } from './flow-tool-registry';
import { resolveKeyToolSight } from './key-tool-sight';
import { BusinessGraphService } from './business-graph.service';
import { AiMemoryService } from './ai-memory.service';
import type { GatewayMessage } from './model-gateway.service';
import { AiUsageService } from './ai-usage.service';

export interface ParsedIntent {
  objective: string;
  urgency: 'low' | 'normal' | 'high' | 'critical';
  scope: string[];
  modules: string[];
  missingInfo: string[];
  actionCandidates: Array<{
    toolName: string;
    description: string;
    confidence: number;
    riskTier: number;
  }>;
  clarificationNeeded: boolean;
  clarificationQuestion?: string;
  rawInput: string;
}

const PARSE_INTENT_FUNCTION = {
  type: 'function' as const,
  function: {
    name: 'parse_intent',
    description: 'Parse user input into a structured intent for the KeyFlowOS AI pipeline',
    parameters: {
      type: 'object',
      properties: {
        objective: { type: 'string', description: 'Clear, specific statement of what the user wants to accomplish' },
        urgency: { type: 'string', enum: ['low', 'normal', 'high', 'critical'], description: 'How urgent this request is based on language and business context' },
        scope: {
          type: 'array',
          items: { type: 'string' },
          description: 'Business areas affected (e.g. "client relationships", "cash flow", "marketing reach")',
        },
        modules: {
          type: 'array',
          items: { type: 'string', enum: ['crm', 'commerce', 'bookings', 'marketing', 'social', 'content', 'projects', 'expenses', 'automations', 'storefront', 'seo', 'documents', 'community', 'marketplace', 'store', 'finance'] },
          description: 'KeyFlowOS modules involved',
        },
        missingInfo: {
          type: 'array',
          items: { type: 'string' },
          description: 'Information needed to fully execute this request that the user did not provide',
        },
        actionCandidates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              toolName: { type: 'string', description: 'The tool name from the available tool registry' },
              description: { type: 'string', description: 'What this action would do in this context' },
              confidence: { type: 'number', description: 'Confidence this action is needed (0-1)' },
              riskTier: { type: 'number', description: 'Risk level 1-4' },
            },
            required: ['toolName', 'description', 'confidence', 'riskTier'],
          },
        },
        clarificationNeeded: { type: 'boolean', description: 'Whether additional info is needed before planning' },
        clarificationQuestion: { type: 'string', description: 'If clarification needed, the question to ask' },
      },
      required: ['objective', 'urgency', 'scope', 'modules', 'missingInfo', 'actionCandidates', 'clarificationNeeded'],
    },
  },
};

@Injectable()
export class IntentParserService {
  private readonly logger = new Logger(IntentParserService.name);

  constructor(
    @Inject(BusinessGraphService) private readonly businessGraph: BusinessGraphService,
    @Inject(AiMemoryService) private readonly memory: AiMemoryService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
    // Appended (specs construct this positionally). Without it the sight is the fail-closed one: no hidden-module tool.
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
  ) {}

  async parse(businessId: string, userInput: string): Promise<ParsedIntent> {
    // RR-INTENT-PARSER-ONE-TOOL-LIST + KEY-TOOL-DOMAIN-HIDE: derive the planner prompt from the single
    // canonical FLOW_TOOLS registry filtered by this business's per-business sight (the same set chat offers),
    // and drop any candidate the model names outside that offered registry set.
    const toolSight = await resolveKeyToolSight(this.prisma, businessId);
    const availableTools = FLOW_TOOLS.map((tool) => tool.name).filter((name) => toolSight.offered(name));
    const availableToolSet = new Set(availableTools);
    const snapshot = await this.businessGraph.getSnapshot(businessId);
    const contextString = this.businessGraph.buildContextString(snapshot);

    const memoryCtx = await this.memory.buildContextBlock(businessId);
    const memorySection = this.memory.buildPromptSection(memoryCtx);

    const systemPrompt = `You are KeyFlow AI's intent parser. Your job is to analyze a user's natural-language request and call the parse_intent function with a structured intent object.

BUSINESS CONTEXT:
${contextString}${memorySection}

AVAILABLE TOOLS:
${availableTools.join(', ')}

RISK TIERS:
- Tier 1: Safe read/organize actions (search, list, create drafts, tag, add notes/tasks)
- Tier 2: Moderate actions requiring quick confirmation (create invoices, reschedule, toggle automations)
- Tier 3: Significant changes requiring explicit approval (delete, cancel)
- Tier 4: High-impact external actions requiring admin approval (send campaigns, publish posts)

Parse the user's input and call parse_intent with the structured result. Be specific about which tools would be needed. If the request is vague, note what clarification is needed.`;

    try {
      const messages: GatewayMessage[] = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userInput },
      ];

      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'intent_parse',
        {
          messages,
          tools: [PARSE_INTENT_FUNCTION],
          toolChoice: { type: 'function', function: { name: 'parse_intent' } },
          maxTokens: 800,
          temperature: 0.3,
          expectedContract: 'intent_parse',
        },
      );

      const toolCall = response.toolCalls?.[0];
      if (!toolCall) {
        this.logger.warn('Gateway did not return expected function call, falling back');
        return this.fallbackParse(userInput);
      }

      const parsed = JSON.parse(toolCall.function.arguments);
      return {
        objective: parsed.objective || userInput,
        urgency: parsed.urgency || 'normal',
        scope: parsed.scope || [],
        modules: parsed.modules || [],
        missingInfo: parsed.missingInfo || [],
        actionCandidates: (parsed.actionCandidates || []).filter((ac: { toolName?: unknown } | null) => typeof ac?.toolName === 'string' && availableToolSet.has(ac.toolName)).map((ac: { toolName: string; description: string; confidence?: unknown; riskTier?: unknown }) => ({
          toolName: ac.toolName,
          description: ac.description,
          confidence: typeof ac.confidence === 'number' ? ac.confidence : 0.5,
          riskTier: typeof ac.riskTier === 'number' ? ac.riskTier : 2,
        })),
        clarificationNeeded: parsed.clarificationNeeded ?? false,
        clarificationQuestion: parsed.clarificationQuestion,
        rawInput: userInput,
      };
    } catch (err: any) {
      this.logger.warn(`Intent parse fallback for: ${userInput.slice(0, 100)}... Error: ${(err as Error).message}`);
      return this.fallbackParse(userInput);
    }
  }

  private fallbackParse(userInput: string): ParsedIntent {
    const lower = userInput.toLowerCase();
    const modules: string[] = [];
    const actionCandidates: ParsedIntent['actionCandidates'] = [];

    if (lower.includes('contact') || lower.includes('client') || lower.includes('lead') || lower.includes('customer')) {
      modules.push('crm');
    }
    if (lower.includes('invoice') || lower.includes('payment') || lower.includes('quote') || lower.includes('product')) {
      modules.push('commerce');
    }
    if (lower.includes('booking') || lower.includes('appointment') || lower.includes('schedule')) {
      modules.push('bookings');
    }
    if (lower.includes('campaign') || lower.includes('email') || lower.includes('newsletter')) {
      modules.push('marketing');
    }
    if (lower.includes('post') || lower.includes('social') || lower.includes('content')) {
      modules.push('content');
    }
    if (lower.includes('project') || lower.includes('task') || lower.includes('milestone')) {
      modules.push('projects');
    }
    if (lower.includes('expense') || lower.includes('budget') || lower.includes('spending')) {
      modules.push('expenses');
    }
    if (lower.includes('automation') || lower.includes('flow') || lower.includes('playbook')) {
      modules.push('automations');
    }

    let urgency: ParsedIntent['urgency'] = 'normal';
    if (lower.includes('urgent') || lower.includes('asap') || lower.includes('immediately') || lower.includes('right now')) {
      urgency = 'high';
    }
    if (lower.includes('critical') || lower.includes('emergency')) {
      urgency = 'critical';
    }

    return {
      objective: userInput,
      urgency,
      scope: modules,
      modules,
      missingInfo: [],
      actionCandidates,
      clarificationNeeded: modules.length === 0,
      clarificationQuestion: modules.length === 0 ? 'Could you be more specific about what you\'d like me to help with?' : undefined,
      rawInput: userInput,
    };
  }
}
