import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { KeyCortexConnectorService } from '../key-cortex-connector.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import { FlowNode, FlowNodeData, FlowDefinition, FlowNodeResult, FLOW_EVENTS } from '../key-cortex-flow-studio.types';

export interface FlowStudioRuntimeHost {
  readonly logger: Logger;
  readonly eventEmitter: EventEmitter2;
  resolveParameters(params: Record<string, unknown>, context: Record<string, unknown>): Record<string, unknown>;
  readonly connector: KeyCortexConnectorService;
  evaluateCondition(data: FlowNodeData, context: Record<string, unknown>): boolean;
  computeDelayMs(data: FlowNodeData): number;
  sleep(ms: number): Promise<void>;
  executeAiDecision(data: FlowNodeData, context: Record<string, unknown>): Promise<unknown>;
  executeWaitFor(data: FlowNodeData, context: Record<string, unknown>): Promise<unknown>;
  executeLoop(node: FlowNode, context: Record<string, unknown>, flow: FlowDefinition): Promise<unknown>;
  executeErrorHandler(data: FlowNodeData, context: Record<string, unknown>): unknown;
  executeNotification(data: FlowNodeData, businessId: string, context: Record<string, unknown>): Promise<unknown>;
  executeTransform(data: FlowNodeData, context: Record<string, unknown>): unknown;
  executeFilter(data: FlowNodeData, context: Record<string, unknown>): unknown;
  resolveValue(path: string, context: Record<string, unknown>): unknown;
  readonly aiUsage: AiUsageService;
  executeNode(node: FlowNode, context: Record<string, unknown>, flow: FlowDefinition): Promise<FlowNodeResult>;
  evaluateExpression(expression: string, context: Record<string, unknown>): boolean;
  interpolateTemplate(template: string, context: Record<string, unknown>): string;
  getNestedValue(obj: unknown, path: string): unknown;
}

export class FlowStudioRuntimeDelegate {
  constructor(private readonly host: FlowStudioRuntimeHost) {}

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
    const startedAt = new Date();
    const startMs = Date.now();
    this.host.logger.debug(`[Node Exec] type=${node.type} id=${node.id} label=${node.data.label}`);
    this.host.eventEmitter.emit(FLOW_EVENTS.NODE_STARTED, { node, flow, context });

    try {
      let output: unknown;

      switch (node.type) {
        // ── Trigger ──
        case 'trigger': {
          output = { triggered: true, timestamp: new Date().toISOString() };
          break;
        }

        // ── Action → delegate to connector ──
        case 'action': {
          if (!node.data.module || !node.data.action) {
            throw new Error(`Action node missing module or action: ${node.id}`);
          }

          // Resolve template parameters from context
          const resolvedParams = this.host.resolveParameters(
            node.data.parameters || {},
            context,
          );

          const command = {
            module: node.data.module as any,
            action: node.data.action,
            parameters: resolvedParams,
            businessId: flow.businessId,
            userId: (context._userId as string) || 'system',
            source: 'key_cortex' as const,
            timestamp: new Date(),
            correlationId: `flow_${flow.id}_${Date.now()}`,
          };

          const result = await this.host.connector.execute(command);
          output = result;
          break;
        }

        // ── Condition → evaluate expression ──
        case 'condition': {
          output = this.host.evaluateCondition(node.data, context);
          break;
        }

        // ── Delay → wait ──
        case 'delay': {
          const delayMs = this.host.computeDelayMs(node.data);
          await this.host.sleep(delayMs);
          output = { delayed: true, delayMs };
          break;
        }

        // ── AI Decision → ask AI ──
        case 'ai_decision': {
          const decision = await this.host.executeAiDecision(node.data, context);
          output = decision;
          break;
        }

        // ── Merge → combine outputs from all input branches ──
        case 'merge': {
          const mergedInputs: Record<string, unknown> = {};
          for (const inputId of node.inputs) {
            const key = `_${inputId}_output`;
            if (context[key] !== undefined) {
              mergedInputs[inputId] = context[key];
            }
          }
          output = { merged: true, inputs: mergedInputs };
          break;
        }

        // ── Split → trigger parallel paths (handled by execution engine) ──
        case 'split': {
          output = { split: true, branches: node.outputs.length };
          break;
        }

        // ── Wait For → poll or listen for event ──
        case 'wait_for': {
          const waitResult = await this.host.executeWaitFor(node.data, context);
          output = waitResult;
          break;
        }

        // ── Loop → iterate ──
        case 'loop': {
          const loopResult = await this.host.executeLoop(
            node,
            context,
            flow,
          );
          output = loopResult;
          break;
        }

        // ── Error Handler → handle error from context ──
        case 'error_handler': {
          output = this.host.executeErrorHandler(node.data, context);
          break;
        }

        // ── Notification → send notification ──
        case 'notification': {
          const notifResult = await this.host.executeNotification(
            node.data,
            flow.businessId,
            context,
          );
          output = notifResult;
          break;
        }

        // ── Transform → apply data mapping ──
        case 'transform': {
          output = this.host.executeTransform(node.data, context);
          break;
        }

        // ── Filter → filter items ──
        case 'filter': {
          output = this.host.executeFilter(node.data, context);
          break;
        }

        default: {
          throw new Error(`Unknown node type: ${node.type}`);
        }
      }

      const executionTimeMs = Date.now() - startMs;
      const result: FlowNodeResult = {
        nodeId: node.id,
        nodeType: node.type,
        status: 'success',
        startedAt,
        completedAt: new Date(),
        output,
        executionTimeMs,
      };

      this.host.eventEmitter.emit(FLOW_EVENTS.NODE_COMPLETED, { result, node, flow });
      return result;
    } catch (err: any) {
      const executionTimeMs = Date.now() - startMs;
      const error = err instanceof Error ? err.message : String(err);
      this.host.logger.error(`[Node Exec] Error on node=${node.id}: ${error}`);

      const result: FlowNodeResult = {
        nodeId: node.id,
        nodeType: node.type,
        status: 'error',
        startedAt,
        completedAt: new Date(),
        error,
        executionTimeMs,
      };

      this.host.eventEmitter.emit(FLOW_EVENTS.NODE_ERROR, { result, node, flow });
      return result;
    }
  }

  // ── 10.2 Condition Evaluation ──

  evaluateCondition(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): boolean {
    if (!data.condition) return true;

    const actualValue = this.host.resolveValue(data.condition, context);
    const operator = data.operator || 'eq';
    const expectedValue = data.value;

    switch (operator) {
      case 'eq':
        return actualValue == expectedValue;
      case 'ne':
        return actualValue != expectedValue;
      case 'gt':
        return Number(actualValue) > Number(expectedValue);
      case 'lt':
        return Number(actualValue) < Number(expectedValue);
      case 'gte':
        return Number(actualValue) >= Number(expectedValue);
      case 'lte':
        return Number(actualValue) <= Number(expectedValue);
      case 'contains':
        return String(actualValue).includes(String(expectedValue));
      case 'exists':
        return actualValue !== undefined && actualValue !== null;
      case 'in':
        if (Array.isArray(expectedValue)) {
          return expectedValue.includes(actualValue);
        }
        return String(expectedValue).split(',').map((s) => s.trim()).includes(String(actualValue));
      default:
        return false;
    }
  }

  // ── 10.3 AI Decision ──

  async executeAiDecision(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    const prompt = data.prompt || 'Make a decision based on the context';
    const options = data.options || ['yes', 'no'];

    const enrichedPrompt = `${prompt}\n\nContext: ${JSON.stringify(context)}\n\nChoose one of: ${options.join(', ')}. Respond with ONLY the chosen option.`;

    const aiResponse = await this.host.aiUsage.trackAndComplete(context.businessId as string, undefined, 'key_flow_interpret', {
      taskCategory: 'classification',
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'You are a decision-making assistant. Respond with ONLY the chosen option.',
        },
        { role: 'user', content: enrichedPrompt },
      ],
      temperature: 0.2,
    });

    const choice =
      typeof aiResponse.content === 'string'
        ? aiResponse.content.trim().toLowerCase()
        : options[0];

    const matchedOption = options.find(
      (o) => choice.includes(o.toLowerCase()),
    );

    return {
      decision: matchedOption || options[0],
      options,
      confidence: matchedOption ? 1.0 : 0.5,
    };
  }

  // ── 10.5 Wait For Execution ──

  async executeWaitFor(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    const eventName = data.waitForEvent || 'default_event';
    const timeoutMs = data.waitTimeoutMs || 86400000; // 24 hours default

    this.host.logger.debug(`[Wait For] Waiting for event "${eventName}" (timeout: ${timeoutMs}ms)`);

    // In production, this would set up a BullMQ job or event listener
    // For now, we simulate with a timeout
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve({ event: eventName, status: 'timeout' });
      }, Math.min(timeoutMs, 30000)); // Cap at 30s for safety

      // Listen for the event via EventEmitter
      const handler = (payload: unknown) => {
        clearTimeout(timeout);
        resolve({ event: eventName, status: 'received', payload });
      };

      this.host.eventEmitter.once(`flow.event.${eventName}`, handler);
    });
  }

  // ── 10.6 Loop Execution ──

  async executeLoop(
    node: FlowNode,
    context: Record<string, unknown>,
    flow: FlowDefinition,
  ): Promise<unknown> {
    const data = node.data;
    const loopType = data.loopType || 'count';
    const iterations: unknown[] = [];

    switch (loopType) {
      case 'count': {
        const count = data.loopCount || 1;
        for (let i = 0; i < count; i++) {
          context._loopIndex = i;
          // Execute the loop body (child nodes)
          const childResults: FlowNodeResult[] = [];
          for (const childId of node.outputs) {
            const childNode = flow.nodes.find((n) => n.id === childId);
            if (childNode) {
              const result = await this.host.executeNode(childNode, context, flow);
              childResults.push(result);
            }
          }
          iterations.push({ index: i, results: childResults });
        }
        break;
      }
      case 'while': {
        let iteration = 0;
        const maxIterations = 100; // Safety limit
        while (
          iteration < maxIterations &&
          this.host.evaluateExpression(data.loopCondition || 'true', context)
        ) {
          context._loopIndex = iteration;
          const childResults: FlowNodeResult[] = [];
          for (const childId of node.outputs) {
            const childNode = flow.nodes.find((n) => n.id === childId);
            if (childNode) {
              const result = await this.host.executeNode(childNode, context, flow);
              childResults.push(result);
            }
          }
          iterations.push({ index: iteration, results: childResults });
          iteration++;
        }
        break;
      }
      case 'for_each': {
        const collectionPath = data.loopCollection || '_collection';
        const collection = this.host.resolveValue(collectionPath, context);
        if (Array.isArray(collection)) {
          for (let i = 0; i < collection.length; i++) {
            context._loopIndex = i;
            context._loopItem = collection[i];
            const childResults: FlowNodeResult[] = [];
            for (const childId of node.outputs) {
              const childNode = flow.nodes.find((n) => n.id === childId);
              if (childNode) {
                const result = await this.host.executeNode(childNode, context, flow);
                childResults.push(result);
              }
            }
            iterations.push({ index: i, item: collection[i], results: childResults });
          }
        }
        break;
      }
    }

    return { loopType, iterations, totalIterations: iterations.length };
  }

  // ── 10.7 Error Handler ──

  executeErrorHandler(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    const error = context._error as string | undefined;
    const errorNodeId = context._errorNodeId as string | undefined;
    const action = data.errorAction || 'notify';

    switch (action) {
      case 'retry':
        return { action: 'retry', error, errorNodeId, maxRetries: data.maxRetries || 3 };
      case 'skip':
        return { action: 'skip', error, errorNodeId };
      case 'notify':
        this.host.eventEmitter.emit(FLOW_EVENTS.NODE_ERROR, {
          error,
          errorNodeId,
          handledBy: 'error_handler',
        });
        return { action: 'notify', error, errorNodeId, notified: true };
      case 'halt':
        throw new Error(`Flow halted by error handler. Original error: ${error}`);
      default:
        return { action: 'unknown', error };
    }
  }

  // ── 10.8 Notification Execution ──

  async executeNotification(
    data: FlowNodeData,
    businessId: string,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    const title = this.host.interpolateTemplate(
      data.notificationTitle || 'Flow Notification',
      context,
    );
    const body = this.host.interpolateTemplate(
      data.notificationBody || '',
      context,
    );
    const channel = data.notificationChannel || 'in_app';
    const priority = data.notificationPriority || 'normal';
    const recipient = data.notificationRecipient || (context._userId as string) || 'system';

    try {
      const result = await this.host.connector.execute({
        module: 'notifications',
        action: 'send_notification',
        parameters: {
          userId: recipient,
          title,
          body,
          priority,
        },
        businessId,
        userId: recipient,
        source: 'key_cortex' as const,
        timestamp: new Date(),
        correlationId: `flow_notif_${Date.now()}`,
      });
      return { sent: true, channel, title, result };
    } catch (err: any) {
      // Fallback: emit event for in-app delivery
      this.host.eventEmitter.emit('notification.send', {
        businessId,
        title,
        body,
        channel,
        priority,
        recipient,
      });
      return { sent: true, channel, title, fallback: true };
    }
  }

  // ── 10.9 Transform Execution ──

  executeTransform(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    const mapping = data.mapping || {};
    const result: Record<string, unknown> = {};

    for (const [targetKey, sourcePath] of Object.entries(mapping)) {
      result[targetKey] = this.host.resolveValue(sourcePath, context);
    }

    // Transform scripts are not executed.
    //
    // This previously ran `new Function('context', 'input', data.transformScript)`
    // over a string stored on the flow node — arbitrary JavaScript in the server
    // process, with no sandbox despite the comment claiming one. Anyone able to
    // author or edit a flow could execute code with full process privileges:
    // filesystem, environment (including DATABASE_URL and signing secrets), and
    // outbound network.
    //
    // Deterministic node types cover the real transform cases; a script field is
    // not worth an RCE surface. Flows carrying one degrade to the mapped result
    // rather than silently doing nothing different.
    if (data.transformScript) {
      this.host.logger.warn(
        '[Transform] transformScript is no longer executed; ignoring it for this node.',
      );
    }

    return result;
  }

  // ── 10.10 Filter Execution ──

  executeFilter(
    data: FlowNodeData,
    context: Record<string, unknown>,
  ): unknown {
    const collection = this.host.resolveValue('_input', context);
    if (!Array.isArray(collection)) {
      return { filtered: [], original: collection };
    }

    const field = data.filterField || '';
    const operator = data.filterOperator || 'eq';
    const value = data.filterValue;

    const filtered = collection.filter((item) => {
      const itemValue = field ? this.host.getNestedValue(item, field) : item;
      switch (operator) {
        case 'eq':
          return itemValue == value;
        case 'ne':
          return itemValue != value;
        case 'gt':
          return Number(itemValue) > Number(value);
        case 'lt':
          return Number(itemValue) < Number(value);
        case 'contains':
          return String(itemValue).includes(String(value));
        case 'starts_with':
          return String(itemValue).startsWith(String(value));
        case 'ends_with':
          return String(itemValue).endsWith(String(value));
        case 'exists':
          return itemValue !== undefined && itemValue !== null;
        case 'in':
          return Array.isArray(value) && value.includes(itemValue);
        default:
          return true;
      }
    });

    return { filtered, total: collection.length, matched: filtered.length };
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
  evaluateExpression(
    expression: string,
    context: Record<string, unknown>,
  ): boolean {
    const expr = (expression ?? '').trim();
    if (!expr) return false;

    // Bare truthiness check: a single context path.
    const bare = /^[A-Za-z_$][\w$.]*$/.exec(expr);
    if (bare) return !!this.host.getNestedValue(context, expr);

    const m =
      /^([A-Za-z_$][\w$.]*)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/.exec(expr);
    if (!m) return false;

    const [, path, op, rawRight] = m;
    const left = this.host.getNestedValue(context, path);

    // Right side is a literal: quoted string, number, boolean, or null.
    let right: unknown;
    const r = rawRight.trim();
    if (/^'.*'$|^".*"$/.test(r)) right = r.slice(1, -1);
    else if (/^-?\d+(\.\d+)?$/.test(r)) right = Number(r);
    else if (r === 'true') right = true;
    else if (r === 'false') right = false;
    else if (r === 'null') right = null;
    else if (/^[A-Za-z_$][\w$.]*$/.test(r)) right = this.host.getNestedValue(context, r);
    else return false;

    switch (op) {
      case '===':
        return left === right;
      case '!==':
        return left !== right;
      case '==':
        return left == right;
      case '!=':
        return left != right;
      case '>':
        return Number(left) > Number(right);
      case '<':
        return Number(left) < Number(right);
      case '>=':
        return Number(left) >= Number(right);
      case '<=':
        return Number(left) <= Number(right);
      default:
        return false;
    }
  }

  // ── 10.14 Cycle Detection ──

  detectCycles(flow: FlowDefinition): string[][] {
    const cycles: string[][] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const dfs = (nodeId: string, path: string[]) => {
      visited.add(nodeId);
      recursionStack.add(nodeId);
      path.push(nodeId);

      const outgoing = flow.edges.filter((e) => e.source === nodeId);
      for (const edge of outgoing) {
        if (!visited.has(edge.target)) {
          dfs(edge.target, [...path]);
        } else if (recursionStack.has(edge.target)) {
          const cycleStart = path.indexOf(edge.target);
          cycles.push([...path.slice(cycleStart), edge.target]);
        }
      }

      recursionStack.delete(nodeId);
    };

    for (const node of flow.nodes) {
      if (!visited.has(node.id)) {
        dfs(node.id, []);
      }
    }

    return cycles;
  }
}
