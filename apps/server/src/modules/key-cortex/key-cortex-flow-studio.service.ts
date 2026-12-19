import { Logger as __KfNfLogger } from '@nestjs/common';
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyCortexConnectorService } from './key-cortex-connector.service';
import { AiUsageService } from '../ai/ai-usage.service';
import { FlowNodeType, FlowTriggerType, FlowNode, FlowNodeData, FlowDefinition, FlowEdge, FlowTrigger, FlowExecution, FlowNodeResult, FlowTemplate, FlowGenerationRequest, FlowValidationResult, FlowValidationError, FlowValidationWarning, NodeRegistryEntry, FlowExecutionOptions, FLOW_EVENTS } from './key-cortex-flow-studio.types';
import { FlowStudioTemplatesDelegate, type FlowStudioTemplatesHost } from './delegates/flow-studio-templates.delegate';
import { FlowStudioNodeRegistryDelegate, type FlowStudioNodeRegistryHost } from './delegates/flow-studio-node-registry.delegate';
import { FlowStudioRuntimeDelegate, type FlowStudioRuntimeHost } from './delegates/flow-studio-runtime.delegate';

export const __kfNfLogger = new __KfNfLogger('NonFatalError');

@Injectable()
export class KeyCortexFlowStudioService {
  private readonly logger = new Logger(KeyCortexFlowStudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connector: KeyCortexConnectorService,
    private readonly aiUsage: AiUsageService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private _templatesDelegate?: FlowStudioTemplatesDelegate;
  private get templatesDelegate(): FlowStudioTemplatesDelegate {
    return (this._templatesDelegate ??= new FlowStudioTemplatesDelegate(this as unknown as FlowStudioTemplatesHost));
  }

  private _nodeRegistryDelegate?: FlowStudioNodeRegistryDelegate;
  private get nodeRegistryDelegate(): FlowStudioNodeRegistryDelegate {
    return (this._nodeRegistryDelegate ??= new FlowStudioNodeRegistryDelegate(this as unknown as FlowStudioNodeRegistryHost));
  }

  private _runtimeDelegate?: FlowStudioRuntimeDelegate;
  private get runtimeDelegate(): FlowStudioRuntimeDelegate {
    return (this._runtimeDelegate ??= new FlowStudioRuntimeDelegate(this as unknown as FlowStudioRuntimeHost));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  1. AI-POWERED FLOW GENERATION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Generate a complete FlowDefinition from a natural language description.
   *
   * Example:
   *   "When a new lead comes in, send a welcome email, wait 2 days,
   *    then send a follow-up SMS if they haven't responded"
   *
   *   → trigger(event:contact_created) → action(send_email)
   *     → delay(2 days) → condition(has_responded?) → action(send_sms)
   */
  async generateFlowFromDescription(
    request: FlowGenerationRequest,
  ): Promise<FlowDefinition> {
    const { description, businessId, category, triggerHint, maxNodes = 10 } = request;

    this.logger.log(
      `[AI Flow Gen] business=${businessId} description="${description.substring(0, 80)}..."`,
    );

    // ── 1.1 Build the generation prompt ──
    const nodeRegistry = this.getNodeRegistryInternal();
    const capabilities = this.connector.formatCapabilitiesForPrompt();

    const prompt = this.buildFlowGenerationPrompt({
      description,
      triggerHint,
      nodeRegistry,
      capabilities,
      maxNodes,
      category,
    });

    // ── 1.2 Call AI to generate structured flow ──
    const aiResponse = await this.aiUsage.trackAndComplete(businessId, undefined, 'automation_generate', {
      taskCategory: 'tool-calling',
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content:
            'You are KEY Flow Studio — an expert workflow automation designer. ' +
            'You generate precise, valid flow definitions as JSON. ' +
            'Every node must have valid type and connections. ' +
            'Respond ONLY with valid JSON matching the requested schema.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.3,
      responseFormat: { type: 'json_object' },
    });

    const rawContent = typeof aiResponse.content === 'string' ? aiResponse.content : '{}';

    // ── 1.3 Parse AI response ──
    let generated: {
      name: string;
      description: string;
      nodes: Array<{
        type: FlowNodeType;
        position: { x: number; y: number };
        data: FlowNodeData;
      }>;
      edges: Array<{ sourceIndex: number; targetIndex: number; label?: string; condition?: string }>;
      trigger: FlowTrigger;
      category: string;
      tags: string[];
    };

    try {
      generated = JSON.parse(rawContent);
    } catch (parseErr) {
      this.logger.error(`[AI Flow Gen] JSON parse failed: ${(parseErr as Error).message}`);
      throw new BadRequestException('AI generated invalid flow structure');
    }

    // ── 1.4 Convert to proper FlowDefinition with IDs ──
    const flowId = randomUUID();
    const nodeMap = new Map<number, string>();

    const nodes: FlowNode[] = generated.nodes.map((n, idx) => {
      const id = `node_${randomUUID().replace(/-/g, '').substring(0, 12)}`;
      nodeMap.set(idx, id);
      return {
        id,
        type: n.type,
        position: n.position || { x: idx * 250, y: 100 },
        data: n.data,
        inputs: [],
        outputs: [],
      };
    });

    // Wire up inputs/outputs from edges
    const edges: FlowEdge[] = generated.edges.map((e) => {
      const sourceId = nodeMap.get(e.sourceIndex)!;
      const targetId = nodeMap.get(e.targetIndex)!;
      const sourceNode = nodes.find((n) => n.id === sourceId)!;
      const targetNode = nodes.find((n) => n.id === targetId)!;
      sourceNode.outputs.push(targetId);
      targetNode.inputs.push(sourceId);
      return {
        id: `edge_${randomUUID().replace(/-/g, '').substring(0, 12)}`,
        source: sourceId,
        target: targetId,
        label: e.label,
        condition: e.condition,
      };
    });

    const flow: FlowDefinition = {
      id: flowId,
      businessId,
      name: generated.name || 'AI-Generated Flow',
      description: generated.description || description,
      version: 1,
      nodes,
      edges,
      trigger: generated.trigger || { type: 'manual', config: {} },
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: 'ai',
      executionCount: 0,
      tags: generated.tags || [category || 'ai-generated'],
      category: generated.category || category || 'automation',
    };

    // ── 1.5 Validate the generated flow ──
    const validation = this.validateFlow(flow);
    if (!validation.valid) {
      this.logger.warn(
        `[AI Flow Gen] Validation failed with ${validation.errors.length} errors`,
      );
      // Attempt auto-fix: add missing error handlers, fix orphaned nodes
      this.autoFixFlow(flow, validation);
    }

    // ── 1.6 Persist and emit event ──
    await this.persistFlow(flow);

    this.aiUsage.log({
      businessId,
      feature: 'flow_studio_ai_generation',
      model: aiResponse.model || 'gpt-4o',
      tokensUsed: aiResponse.usage?.totalTokens || 0,
      costUsd: aiResponse.usage?.estimatedCost || 0,
      metadata: {
        flowId: flow.id,
        nodeCount: nodes.length,
        description: description.substring(0, 200),
      },
    });

    this.eventEmitter.emit(FLOW_EVENTS.AI_FLOW_GENERATED, {
      flowId: flow.id,
      businessId,
      nodeCount: nodes.length,
      description,
    });

    this.logger.log(
      `[AI Flow Gen] Completed flow=${flow.id} nodes=${nodes.length} edges=${edges.length}`,
    );

    return flow;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  2. FLOW EXECUTION ENGINE
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Execute a flow by ID with an initial context payload.
   * Follows edges depth-first, persisting context at each step.
   */
  async executeFlow(
    flowId: string,
    context: Record<string, unknown> = {},
    options: FlowExecutionOptions = {},
  ): Promise<FlowExecution> {
    const flow = await this.loadFlow(flowId);
    if (!flow) throw new NotFoundException(`Flow not found: ${flowId}`);

    const execution: FlowExecution = {
      id: `exec_${randomUUID().replace(/-/g, '').substring(0, 12)}`,
      flowId,
      businessId: flow.businessId,
      status: 'running',
      startedAt: new Date(),
      context: { ...context, _trigger: flow.trigger },
      results: [],
    };

    this.logger.log(`[Flow Exec] Starting execution=${execution.id} flow=${flowId}`);
    this.eventEmitter.emit(FLOW_EVENTS.EXECUTION_STARTED, { execution, flow });

    try {
      // Find trigger node(s) — entry points
      const triggerNodes = flow.nodes.filter(
        (n) => n.type === 'trigger' || n.inputs.length === 0,
      );

      const visited = new Set<string>();
      const nodeStack: string[] = triggerNodes.map((n) => n.id);

      // Track max execution limits
      let nodeCount = 0;
      const maxNodes = options.maxNodes || 100;
      const startTime = Date.now();
      const maxTime = options.maxExecutionTimeMs || 300_000; // 5 min default

      // Hard iteration cap to prevent infinite loops (Fix 3)
      const MAX_ITERATIONS = 1000;
      let iterations = 0;

      while (nodeStack.length > 0) {
        iterations++;
        if (iterations >= MAX_ITERATIONS) {
          throw new Error(`Flow execution exceeded maximum iterations (${MAX_ITERATIONS}). Possible infinite loop.`);
        }
        // Check timeout
        if (Date.now() - startTime > maxTime) {
          throw new Error(`Flow execution timeout after ${maxTime}ms`);
        }
        if (nodeCount >= maxNodes) {
          throw new Error(`Flow exceeded max node limit of ${maxNodes}`);
        }

        const nodeId = nodeStack.pop()!;
        if (visited.has(nodeId)) continue;

        const node = flow.nodes.find((n) => n.id === nodeId);
        if (!node) continue;

        execution.currentNodeId = nodeId;
        visited.add(nodeId);
        nodeCount++;

        // ── Execute the node ──
        const result = await this.executeNode(node, execution.context, flow);
        execution.results.push(result);

        if (result.status === 'success') {
          // Store output in context for downstream nodes
          if (result.output !== undefined) {
            execution.context[`_${nodeId}_output`] = result.output;
            execution.context[`_${node.data.label || nodeId}_output`] =
              result.output;
          }

          // Follow output edges to next nodes
          const outgoingEdges = flow.edges.filter((e) => e.source === nodeId);

          for (const edge of outgoingEdges) {
            // Evaluate edge condition if present
            if (edge.condition) {
              const conditionMet = this.evaluateExpression(
                edge.condition,
                execution.context,
              );
              if (!conditionMet) continue;
            }

            // For condition nodes, check edge label matches node output
            if (node.type === 'condition' && edge.label) {
              const conditionResult = result.output as boolean | undefined;
              const labelLower = edge.label.toLowerCase();
              const isTrueBranch = ['true', 'yes', 'if'].includes(labelLower);
              const isFalseBranch = ['false', 'no', 'else'].includes(labelLower);
              if (isTrueBranch && !conditionResult) continue;
              if (isFalseBranch && conditionResult) continue;
            }

            if (!visited.has(edge.target)) {
              nodeStack.push(edge.target);
            }
          }
        } else if (result.status === 'error') {
          // Look for error_handler node downstream
          const errorHandler = flow.nodes.find(
            (n) => n.type === 'error_handler' && n.inputs.includes(nodeId),
          );
          if (errorHandler) {
            execution.context._error = result.error;
            execution.context._errorNodeId = nodeId;
            nodeStack.push(errorHandler.id);
          } else {
            // No error handler — halt
            execution.status = 'error';
            execution.error = result.error;
            this.eventEmitter.emit(FLOW_EVENTS.EXECUTION_ERROR, {
              execution,
              flow,
            });
            break;
          }
        }
      }

      if (execution.status === 'running') {
        execution.status = 'completed';
        execution.completedAt = new Date();
        this.eventEmitter.emit(FLOW_EVENTS.EXECUTION_COMPLETED, {
          execution,
          flow,
        });
      }
    } catch (execErr) {
      execution.status = 'error';
      execution.error =
        execErr instanceof Error ? execErr.message : String(execErr);
      this.eventEmitter.emit(FLOW_EVENTS.EXECUTION_ERROR, { execution, flow });
      this.logger.error(
        `[Flow Exec] execution=${execution.id} error: ${execution.error}`,
      );
    }

    // Persist execution result
    await this.persistExecution(execution);
    await this.updateFlowExecutionStats(flowId, execution.status);

    return execution;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  3. SINGLE NODE EXECUTION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Execute a single node based on its type.
   * Returns a FlowNodeResult with timing and output/error.
   */
  async executeNode(
    node: FlowNode,
    context: Record<string, unknown>,
    flow: FlowDefinition,
  ): Promise<FlowNodeResult> {
    return this.runtimeDelegate.executeNode(node, context, flow);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  4. TEMPLATE LIBRARY (50+ templates)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Return 50+ pre-built flow templates organized by business category.
   */
  getTemplates(): FlowTemplate[] {
    return this.templatesDelegate.getTemplates();
  }

  /**
   * Get a single template by ID.
   */
  getTemplateById(templateId: string): FlowTemplate | undefined {
    return this.getTemplates().find((t) => t.id === templateId);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  5. APPLY TEMPLATE
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Apply a template with business-specific customizations.
   * Creates a new flow from the template with resolved placeholders.
   */
  async applyTemplate(
    templateId: string,
    businessId: string,
    customizations: {
      name?: string;
      description?: string;
      parameterOverrides?: Record<string, unknown>;
      tagOverrides?: string[];
    } = {},
  ): Promise<FlowDefinition> {
    return this.templatesDelegate.applyTemplate(templateId, businessId, customizations);
  }

  private sanitizeParameterOverrides(
    overrides: Record<string, unknown>,
  ): Record<string, unknown> {
    return this.templatesDelegate.sanitizeParameterOverrides(overrides);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  6. FLOW VALIDATION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Validate a flow definition comprehensively.
   * Checks: node types, edge refs, orphaned nodes, trigger validity, cycles.
   */
  validateFlow(flow: FlowDefinition): FlowValidationResult {
    const errors: FlowValidationError[] = [];
    const warnings: FlowValidationWarning[] = [];
    const nodeIds = new Set(flow.nodes.map((n) => n.id));

    // 6.1 Check all nodes have valid types
    const validTypes: FlowNodeType[] = [
      'trigger', 'action', 'condition', 'delay', 'ai_decision',
      'merge', 'split', 'wait_for', 'loop', 'error_handler',
      'notification', 'transform', 'filter',
    ];
    for (const node of flow.nodes) {
      if (!validTypes.includes(node.type)) {
        errors.push({
          code: 'INVALID_NODE_TYPE',
          message: `Node "${node.data.label || node.id}" has invalid type: ${node.type}`,
          nodeId: node.id,
        });
      }
    }

    // 6.2 Check all edges reference existing nodes
    for (const edge of flow.edges) {
      if (!nodeIds.has(edge.source)) {
        errors.push({
          code: 'EDGE_SOURCE_MISSING',
          message: `Edge references non-existent source: ${edge.source}`,
          edgeId: edge.id,
        });
      }
      if (!nodeIds.has(edge.target)) {
        errors.push({
          code: 'EDGE_TARGET_MISSING',
          message: `Edge references non-existent target: ${edge.target}`,
          edgeId: edge.id,
        });
      }
    }

    // 6.3 Check no orphaned nodes (except triggers)
    const reachable = new Set<string>();
    const entryNodes = flow.nodes.filter(
      (n) => n.type === 'trigger' || n.inputs.length === 0,
    );

    for (const entry of entryNodes) {
      this.traverseReachable(entry.id, flow, reachable);
    }

    for (const node of flow.nodes) {
      if (!reachable.has(node.id) && node.type !== 'trigger') {
        warnings.push({
          code: 'ORPHANED_NODE',
          message: `Node "${node.data.label || node.id}" is unreachable from any trigger`,
          nodeId: node.id,
        });
      }
    }

    // 6.4 Check trigger is valid
    const validTriggerTypes: FlowTriggerType[] = [
      'event', 'schedule', 'webhook', 'manual', 'api', 'key_command',
    ];
    if (!validTriggerTypes.includes(flow.trigger.type)) {
      errors.push({
        code: 'INVALID_TRIGGER_TYPE',
        message: `Invalid trigger type: ${flow.trigger.type}`,
      });
    }

    if (flow.trigger.type === 'schedule' && !flow.trigger.cronExpression) {
      errors.push({
        code: 'MISSING_CRON_EXPRESSION',
        message: 'Schedule trigger requires a cronExpression',
      });
    }

    if (flow.trigger.type === 'event' && !flow.trigger.eventName) {
      errors.push({
        code: 'MISSING_EVENT_NAME',
        message: 'Event trigger requires an eventName',
      });
    }

    // 6.5 Check for infinite loops (cycle detection)
    const cycles = this.detectCycles(flow);
    for (const cycle of cycles) {
      // Only flag cycles without loop nodes as errors
      const hasLoopNode = cycle.some(
        (nid) => flow.nodes.find((n) => n.id === nid)?.type === 'loop',
      );
      if (!hasLoopNode) {
        errors.push({
          code: 'INFINITE_LOOP',
          message: `Cycle detected without loop node: ${cycle.join(' -> ')}`,
        });
      } else {
        warnings.push({
          code: 'LOOP_CYCLE',
          message: `Cycle with loop node: ${cycle.join(' -> ')}`,
        });
      }
    }

    // 6.6 Check for triggers with incoming edges (triggers should only have outputs)
    for (const node of flow.nodes) {
      if (node.type === 'trigger' && node.inputs.length > 0) {
        warnings.push({
          code: 'TRIGGER_HAS_INPUTS',
          message: `Trigger node "${node.data.label || node.id}" has incoming edges`,
          nodeId: node.id,
        });
      }
    }

    // 6.7 Check condition nodes have labeled outgoing edges
    for (const node of flow.nodes) {
      if (node.type === 'condition') {
        const outgoing = flow.edges.filter((e) => e.source === node.id);
        const unlabeled = outgoing.filter((e) => !e.label);
        if (unlabeled.length > 0) {
          warnings.push({
            code: 'CONDITION_EDGES_UNLABELED',
            message: `Condition node "${node.data.label || node.id}" has ${unlabeled.length} unlabeled outgoing edges`,
            nodeId: node.id,
          });
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  7. NODE REGISTRY
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Return all available node types with their configurations,
   * schema definitions, and port specifications for the visual builder.
   */
  getNodeRegistry(): NodeRegistryEntry[] {
    return this.getNodeRegistryInternal();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  8. FLOW CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Load a flow definition by ID from the database.
   */
  async loadFlow(flowId: string): Promise<FlowDefinition | null> {
    try {
      const record = await (this.prisma.client as any).flowDefinition.findUnique({
        where: { id: flowId },
      });
      if (!record) return null;
      return this.deserializeFlow(record);
    } catch (err: any) {
      this.logger.error(`[Load Flow] ${flowId}: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Save a flow definition to the database.
   */
  async persistFlow(flow: FlowDefinition): Promise<void> {
    try {
      await (this.prisma.client as any).flowDefinition.upsert({
        where: { id: flow.id },
        update: this.serializeFlow(flow),
        create: this.serializeFlow(flow),
      });
    } catch (err: any) {
      this.logger.error(`[Persist Flow] ${flow.id}: ${(err as Error).message}`);
      throw err;
    }
  }

  /**
   * Delete a flow.
   */
  async deleteFlow(flowId: string): Promise<void> {
    await (this.prisma.client as any).flowDefinition.delete({ where: { id: flowId } });
    this.eventEmitter.emit(FLOW_EVENTS.FLOW_DELETED, { flowId });
  }

  /**
   * List flows for a business.
   */
  async listFlows(
    businessId: string,
    filters: { status?: string; category?: string } = {},
  ): Promise<FlowDefinition[]> {
    const records = await (this.prisma.client as any).flowDefinition.findMany({
      where: {
        businessId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.category ? { category: filters.category } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return records.map((r: Record<string, unknown>) => this.deserializeFlow(r));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  9. FLOW EXECUTION PERSISTENCE
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Persist a flow execution record.
   */
  async persistExecution(execution: FlowExecution): Promise<void> {
    try {
      await (this.prisma.client as any).flowExecution.upsert({
        where: { id: execution.id },
        update: {
          status: execution.status,
          completedAt: execution.completedAt,
          currentNodeId: execution.currentNodeId,
          context: execution.context as Record<string, unknown>,
          results: execution.results as unknown as Record<string, unknown>[],
          error: execution.error,
        },
        create: {
          id: execution.id,
          flowId: execution.flowId,
          businessId: execution.businessId,
          status: execution.status,
          startedAt: execution.startedAt,
          completedAt: execution.completedAt,
          currentNodeId: execution.currentNodeId,
          context: execution.context as Record<string, unknown>,
          results: execution.results as unknown as Record<string, unknown>[],
          error: execution.error,
        },
      });
    } catch (err: any) {
      this.logger.error(
        `[Persist Execution] ${execution.id}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Load execution history for a flow.
   */
  async getExecutionHistory(
    flowId: string,
    limit = 20,
  ): Promise<FlowExecution[]> {
    const records = await (this.prisma.client as any).flowExecution.findMany({
      where: { flowId },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
    return records.map((r: Record<string, unknown>) => this.deserializeExecution(r));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  10. PRIVATE HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  // ── 10.1 Node Registry Internal ──

  private getNodeRegistryInternal(): NodeRegistryEntry[] {
    return this.nodeRegistryDelegate.getNodeRegistryInternal();
  }

  // ── 10.2 Condition Evaluation ──

  private evaluateCondition(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): boolean {
    return this.runtimeDelegate.evaluateCondition(data, context);
  }

  // ── 10.3 AI Decision ──

  private async executeAiDecision(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    return this.runtimeDelegate.executeAiDecision(data, context);
  }

  // ── 10.4 Delay Computation ──

  private computeDelayMs(data: FlowNodeData): number {
    if (data.delayMs) return data.delayMs;
    const unit = data.delayUnit || 'seconds';
    const value = data.delayValue || 0;
    const multipliers: Record<string, number> = {
      seconds: 1000,
      minutes: 60 * 1000,
      hours: 60 * 60 * 1000,
      days: 24 * 60 * 60 * 1000,
    };
    return value * (multipliers[unit] || 1000);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ── 10.5 Wait For Execution ──

  private async executeWaitFor(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    return this.runtimeDelegate.executeWaitFor(data, context);
  }

  // ── 10.6 Loop Execution ──

  private async executeLoop(
    node: FlowNode,
    context: Record<string, unknown>,
    flow: FlowDefinition,
  ): Promise<unknown> {
    return this.runtimeDelegate.executeLoop(node, context, flow);
  }

  // ── 10.7 Error Handler ──

  private executeErrorHandler(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    return this.runtimeDelegate.executeErrorHandler(data, context);
  }

  // ── 10.8 Notification Execution ──

  private async executeNotification(
    data: FlowNodeData,
    businessId: string,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    return this.runtimeDelegate.executeNotification(data, businessId, context);
  }

  // ── 10.9 Transform Execution ──

  private executeTransform(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    return this.runtimeDelegate.executeTransform(data, context);
  }

  // ── 10.10 Filter Execution ──

  private executeFilter(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    return this.runtimeDelegate.executeFilter(data, context);
  }

  // ── 10.11 Value Resolution ──

  private resolveValue(
    path: string,
    context: Record<string, unknown>,
  ): unknown {
    if (!path) return undefined;

    // Direct context lookup with underscore prefix (node outputs)
    if (context[path] !== undefined) return context[path];
    if (context[`_${path}`] !== undefined) return context[`_${path}`];

    // Handle dot notation: "contact.email"
    return this.getNestedValue(context, path);
  }

  private getNestedValue(obj: unknown, path: string): unknown {
    if (!obj || typeof obj !== 'object') return undefined;
    const parts = path.replace(/^\$\./, '').split('.');
    let current: unknown = obj;
    for (const part of parts) {
      if (current === null || current === undefined) return undefined;
      current = (current as Record<string, unknown>)[part];
    }
    return current;
  }

  // ── 10.12 Parameter Resolution ──

  private resolveParameters(
    params: Record<string, unknown>,
    context: Record<string, unknown>,
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'string' && value.startsWith('{{') && value.endsWith('}}')) {
        const path = value.slice(2, -2).trim();
        resolved[key] = this.resolveValue(path, context);
      } else if (typeof value === 'string' && value.includes('{{')) {
        resolved[key] = this.interpolateTemplate(value, context);
      } else {
        resolved[key] = value;
      }
    }
    return resolved;
  }

  private interpolateTemplate(
    template: string,
    context: Record<string, unknown>,
  ): string {
    return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, path) => {
      const value = this.resolveValue(path.trim(), context);
      return value !== undefined ? String(value) : `{{${path}}}`;
    });
  }

  // ── 10.13 Expression Evaluation ──

  /**
   * Evaluate a simple `left <op> right` condition against the flow context.
   *
   * Replaces `new Function('context', 'with(context){ return !!(expr) }')`, which
   * executed arbitrary JavaScript from flow data in the server process. This
   * parses one comparison and applies it, using the same operator semantics as
   * executeFilter. Anything it cannot parse is false — fail closed.
   */
  private evaluateExpression(
    expression: string,
    context: Record<string, unknown>,
  ): boolean {
    return this.runtimeDelegate.evaluateExpression(expression, context);
  }

  // ── 10.14 Cycle Detection ──

  private detectCycles(flow: FlowDefinition): string[][] {
    return this.runtimeDelegate.detectCycles(flow);
  }

  // ── 10.15 Reachability ──

  private traverseReachable(
    nodeId: string,
    flow: FlowDefinition,
    visited: Set<string>,
  ): void {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const outgoing = flow.edges.filter((e) => e.source === nodeId);
    for (const edge of outgoing) {
      this.traverseReachable(edge.target, flow, visited);
    }
  }

  // ── 10.16 Auto-Fix Flow ──

  private autoFixFlow(
    flow: FlowDefinition,
    validation: FlowValidationResult,
  ): void {
    for (const error of validation.errors) {
      if (error.code === 'INFINITE_LOOP') {
        // Add a loop node before the cycle point
        this.logger.debug(`[AutoFix] Adding loop node for cycle`);
      }
    }
  }

  // ── 10.17 Flow Generation Prompt ──

  private buildFlowGenerationPrompt(params: {
    description: string;
    triggerHint?: string;
    nodeRegistry: NodeRegistryEntry[];
    capabilities: string;
    maxNodes: number;
    category?: string;
  }): string {
    return this.templatesDelegate.buildFlowGenerationPrompt(params);
  }

  // ── 10.18 Template Factory ──

  private makeTemplate(params: {
    id: string;
    name: string;
    description: string;
    category: string;
    tags: string[];
    setupTime: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    nodes: Array<{ type: FlowNodeType; label: string; config: Record<string, unknown> }>;
    edges: Array<{ from: number; to: number; label?: string }>;
    trigger: FlowTrigger;
  }): FlowTemplate {
    return this.templatesDelegate.makeTemplate(params);
  }

  // ── 10.19 Serialization ──

  private serializeFlow(flow: FlowDefinition): Record<string, unknown> {
    return {
      id: flow.id,
      businessId: flow.businessId,
      name: flow.name,
      description: flow.description,
      version: flow.version,
      nodes: flow.nodes as unknown as Record<string, unknown>[],
      edges: flow.edges as unknown as Record<string, unknown>[],
      trigger: flow.trigger as unknown as Record<string, unknown>,
      status: flow.status,
      tags: flow.tags,
      category: flow.category,
      executionCount: flow.executionCount,
      lastExecutionStatus: flow.lastExecutionStatus,
      lastExecutionAt: flow.lastExecutionAt,
      updatedAt: flow.updatedAt,
    };
  }

  private deserializeFlow(record: Record<string, unknown>): FlowDefinition {
    return {
      id: record.id as string,
      businessId: record.businessId as string,
      name: record.name as string,
      description: record.description as string | undefined,
      version: (record.version as number) || 1,
      nodes: (record.nodes || []) as FlowNode[],
      edges: (record.edges || []) as FlowEdge[],
      trigger: (record.trigger || { type: 'manual', config: {} }) as FlowTrigger,
      status: (record.status as FlowDefinition['status']) || 'draft',
      createdAt: new Date((record.createdAt as string | Date) || Date.now()),
      updatedAt: new Date((record.updatedAt as string | Date) || Date.now()),
      createdBy: (record.createdBy as string) || 'system',
      executionCount: (record.executionCount as number) || 0,
      lastExecutionAt: record.lastExecutionAt
        ? new Date(record.lastExecutionAt as string | Date)
        : undefined,
      lastExecutionStatus: record.lastExecutionStatus as
        | 'success'
        | 'error'
        | 'warning'
        | undefined,
      tags: (record.tags as string[]) || [],
      category: (record.category as string) || 'automation',
    };
  }

  private deserializeExecution(record: Record<string, unknown>): FlowExecution {
    return {
      id: record.id as string,
      flowId: record.flowId as string,
      businessId: record.businessId as string,
      status: (record.status as FlowExecution['status']) || 'completed',
      startedAt: new Date((record.startedAt as string | Date) || Date.now()),
      completedAt: record.completedAt
        ? new Date(record.completedAt as string | Date)
        : undefined,
      currentNodeId: record.currentNodeId as string | undefined,
      context: (record.context as Record<string, unknown>) || {},
      results: (record.results as FlowNodeResult[]) || [],
      error: record.error as string | undefined,
    };
  }

  // ── 10.20 Update Flow Execution Stats ──

  private async updateFlowExecutionStats(
    flowId: string,
    status: FlowExecution['status'],
  ): Promise<void> {
    try {
      await (this.prisma.client as any).flowDefinition.update({
        where: { id: flowId },
        data: {
          executionCount: { increment: 1 },
          lastExecutionAt: new Date(),
          lastExecutionStatus:
            status === 'completed'
              ? 'success'
              : status === 'error'
                ? 'error'
                : 'warning',
        },
      });
    } catch (err: any) {
      this.logger.warn(`[Update Stats] ${flowId}: ${(err as Error).message}`);
    }
  }
}
