import { NodeRegistryEntry, NodePort } from '../key-cortex-flow-studio.types';

export type FlowStudioNodeRegistryHost = object;

export class FlowStudioNodeRegistryDelegate {
  constructor(private readonly _host: FlowStudioNodeRegistryHost) {}

  // ═══════════════════════════════════════════════════════════════════════════
  //  10. PRIVATE HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  // ── 10.1 Node Registry Internal ──

  getNodeRegistryInternal(): NodeRegistryEntry[] {
    const baseInput: NodePort = {
      id: 'input',
      label: 'Input',
      description: 'Incoming connection',
      required: false,
      maxConnections: 10,
    };
    const baseOutput: NodePort = {
      id: 'output',
      label: 'Output',
      description: 'Outgoing connection',
      required: false,
      maxConnections: 10,
    };

    return [
      {
        type: 'trigger',
        name: 'Trigger',
        description: 'Event that starts the flow',
        category: 'Core',
        icon: 'Zap',
        color: '#10B981',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Trigger' },
          { name: 'description', type: 'string', label: 'Description', required: false },
          { name: 'eventName', type: 'string', label: 'Event Name', required: false, placeholder: 'contact_created' },
          { name: 'cronExpression', type: 'string', label: 'Cron Expression', required: false, placeholder: '0 9 * * *' },
          { name: 'webhookPath', type: 'string', label: 'Webhook Path', required: false },
        ],
        inputPorts: [],
        outputPorts: [{ ...baseOutput, id: 'output', required: true }],
        defaultData: { label: 'Trigger', config: {} },
      },
      {
        type: 'action',
        name: 'Action',
        description: 'Execute an action via KeyCortexConnector',
        category: 'Core',
        icon: 'Play',
        color: '#3B82F6',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Action' },
          { name: 'description', type: 'string', label: 'Description', required: false },
          { name: 'module', type: 'select', label: 'Module', required: true, options: ['crm', 'commerce', 'bookings', 'communications', 'content', 'notifications', 'projects', 'analytics', 'finance', 'settings', 'activity', 'autopilot', 'temporal', 'inbox'] },
          { name: 'action', type: 'string', label: 'Action Name', required: true, placeholder: 'send_email' },
          { name: 'parameters', type: 'json', label: 'Parameters', required: false },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [{ ...baseOutput, required: true }],
        defaultData: { label: 'Action', config: {}, module: 'crm', action: 'send_message' },
      },
      {
        type: 'condition',
        name: 'Condition',
        description: 'Branch based on a condition evaluation',
        category: 'Logic',
        icon: 'GitBranch',
        color: '#F59E0B',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Condition' },
          { name: 'description', type: 'string', label: 'Description', required: false },
          { name: 'condition', type: 'expression', label: 'Condition Field', required: true, placeholder: 'contact.status' },
          { name: 'operator', type: 'select', label: 'Operator', required: true, options: ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains', 'exists', 'in'], defaultValue: 'eq' },
          { name: 'value', type: 'string', label: 'Value', required: false },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { id: 'true', label: 'True', description: 'Condition is true', required: false },
          { id: 'false', label: 'False', description: 'Condition is false', required: false },
        ],
        defaultData: { label: 'Condition?', config: {}, condition: '', operator: 'eq' },
      },
      {
        type: 'delay',
        name: 'Delay',
        description: 'Wait for a specified time',
        category: 'Timing',
        icon: 'Clock',
        color: '#8B5CF6',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Delay' },
          { name: 'delayUnit', type: 'select', label: 'Unit', required: true, options: ['seconds', 'minutes', 'hours', 'days'], defaultValue: 'hours' },
          { name: 'delayValue', type: 'number', label: 'Value', required: true, defaultValue: 1 },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [{ ...baseOutput, required: true }],
        defaultData: { label: 'Wait', config: {}, delayUnit: 'hours', delayValue: 1 },
      },
      {
        type: 'ai_decision',
        name: 'AI Decision',
        description: 'Let KEY AI make a routing decision',
        category: 'AI',
        icon: 'Brain',
        color: '#EC4899',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'AI Decision' },
          { name: 'prompt', type: 'string', label: 'AI Prompt', required: true, placeholder: 'Should we email or SMS this customer?' },
          { name: 'options', type: 'json', label: 'Options', required: false, placeholder: '["email", "sms", "call"]' },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { ...baseOutput, id: 'choice_1', label: 'Choice 1' },
          { ...baseOutput, id: 'choice_2', label: 'Choice 2' },
          { ...baseOutput, id: 'choice_3', label: 'Choice 3' },
        ],
        defaultData: { label: 'AI Decide', config: {}, prompt: '' },
      },
      {
        type: 'merge',
        name: 'Merge',
        description: 'Merge multiple parallel paths into one',
        category: 'Logic',
        icon: 'Merge',
        color: '#6366F1',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Merge' },
        ],
        inputPorts: [
          { id: 'input_1', label: 'Input 1', required: true },
          { id: 'input_2', label: 'Input 2', required: true },
          { id: 'input_3', label: 'Input 3', required: false },
        ],
        outputPorts: [{ ...baseOutput, required: true }],
        defaultData: { label: 'Merge', config: {} },
      },
      {
        type: 'split',
        name: 'Split',
        description: 'Split execution into parallel paths',
        category: 'Logic',
        icon: 'Split',
        color: '#06B6D4',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Split' },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { id: 'branch_1', label: 'Branch 1', required: true },
          { id: 'branch_2', label: 'Branch 2', required: true },
          { id: 'branch_3', label: 'Branch 3', required: false },
        ],
        defaultData: { label: 'Split', config: {} },
      },
      {
        type: 'wait_for',
        name: 'Wait For Event',
        description: 'Wait for an external event to occur',
        category: 'Timing',
        icon: 'Hourglass',
        color: '#A78BFA',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Wait For' },
          { name: 'waitForEvent', type: 'string', label: 'Event Name', required: true, placeholder: 'payment_received' },
          { name: 'waitTimeoutMs', type: 'number', label: 'Timeout (ms)', required: false, defaultValue: 86400000 },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { id: 'received', label: 'Received', required: true },
          { id: 'timeout', label: 'Timeout', required: false },
        ],
        defaultData: { label: 'Wait For Event', config: {}, waitForEvent: '' },
      },
      {
        type: 'loop',
        name: 'Loop',
        description: 'Repeat N times or until a condition is met',
        category: 'Logic',
        icon: 'Repeat',
        color: '#14B8A6',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Loop' },
          { name: 'loopType', type: 'select', label: 'Loop Type', required: true, options: ['count', 'while', 'for_each'], defaultValue: 'count' },
          { name: 'loopCount', type: 'number', label: 'Count', required: false, defaultValue: 3 },
          { name: 'loopCondition', type: 'expression', label: 'Condition', required: false, placeholder: 'retryCount < 3' },
          { name: 'loopCollection', type: 'string', label: 'Collection Path', required: false, placeholder: 'context.items' },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { id: 'body', label: 'Body', description: 'Loop iteration body', required: true },
          { id: 'done', label: 'Done', description: 'Loop completed', required: true },
        ],
        defaultData: { label: 'Loop', config: {}, loopType: 'count', loopCount: 3 },
      },
      {
        type: 'error_handler',
        name: 'Error Handler',
        description: 'Catch and handle errors from upstream nodes',
        category: 'Core',
        icon: 'ShieldAlert',
        color: '#EF4444',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Error Handler' },
          { name: 'errorAction', type: 'select', label: 'Error Action', required: true, options: ['retry', 'skip', 'notify', 'halt'], defaultValue: 'notify' },
          { name: 'maxRetries', type: 'number', label: 'Max Retries', required: false, defaultValue: 3 },
          { name: 'retryDelayMs', type: 'number', label: 'Retry Delay (ms)', required: false, defaultValue: 5000 },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [{ ...baseOutput, required: false }],
        defaultData: { label: 'On Error', config: {}, errorAction: 'notify', maxRetries: 3 },
      },
      {
        type: 'notification',
        name: 'Notification',
        description: 'Send in-app, push, email, or SMS notification',
        category: 'Core',
        icon: 'Bell',
        color: '#F97316',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Notify' },
          { name: 'notificationTitle', type: 'string', label: 'Title', required: true },
          { name: 'notificationBody', type: 'string', label: 'Body', required: true },
          { name: 'notificationChannel', type: 'select', label: 'Channel', required: true, options: ['push', 'email', 'sms', 'in_app'], defaultValue: 'in_app' },
          { name: 'notificationPriority', type: 'select', label: 'Priority', required: false, options: ['low', 'normal', 'high', 'urgent'], defaultValue: 'normal' },
          { name: 'notificationRecipient', type: 'string', label: 'Recipient User ID', required: false },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [{ ...baseOutput, required: false }],
        defaultData: { label: 'Notify', config: {}, notificationTitle: '', notificationBody: '', notificationChannel: 'in_app' },
      },
      {
        type: 'transform',
        name: 'Transform',
        description: 'Transform and map data fields',
        category: 'Data',
        icon: 'ArrowLeftRight',
        color: '#84CC16',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Transform' },
          { name: 'mapping', type: 'json', label: 'Field Mapping', required: false, placeholder: '{"newField": "oldField"}' },
          { name: 'transformScript', type: 'code', label: 'Transform Script', required: false, placeholder: 'return { ...input, computed: input.a + input.b };' },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [{ ...baseOutput, required: true }],
        defaultData: { label: 'Transform', config: {}, mapping: {} },
      },
      {
        type: 'filter',
        name: 'Filter',
        description: 'Filter items by criteria',
        category: 'Data',
        icon: 'Filter',
        color: '#D946EF',
        configSchema: [
          { name: 'label', type: 'string', label: 'Label', required: true, defaultValue: 'Filter' },
          { name: 'filterField', type: 'string', label: 'Field', required: true },
          { name: 'filterOperator', type: 'select', label: 'Operator', required: true, options: ['eq', 'ne', 'gt', 'lt', 'contains', 'starts_with', 'ends_with', 'exists', 'in'] },
          { name: 'filterValue', type: 'string', label: 'Value', required: false },
        ],
        inputPorts: [{ ...baseInput, required: true }],
        outputPorts: [
          { id: 'pass', label: 'Pass', required: true },
          { id: 'fail', label: 'Fail', required: false },
        ],
        defaultData: { label: 'Filter', config: {}, filterField: '', filterOperator: 'eq' },
      },
    ];
  }
}
