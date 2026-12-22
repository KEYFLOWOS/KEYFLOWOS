import type { ModuleCapability } from '../key-cortex-connector.types';

export const AUTOMATION_AND_FLOW_CAPABILITIES: ModuleCapability[] = [
    // ── 6. FLOW ─────────────────────────────────────────────────────────────
    {
      module: 'flow',
      description: 'Visual automation builder — triggers, conditions, actions, and flow orchestration.',
      actions: [
        {
          name: 'create_automation',
          description: 'Build a new automation flow.',
          parameters: [
            { name: 'name', type: 'string', description: 'Flow name', required: true },
            { name: 'trigger', type: 'enum', description: 'Trigger type', enumValues: ['contact_created', 'contact_tagged', 'invoice_paid', 'booking_confirmed', 'form_submitted', 'timer', 'webhook', 'manual'], required: true },
            { name: 'actions', type: 'array', description: 'Sequence of actions', required: true },
            { name: 'conditions', type: 'array', description: 'Conditional branches', required: false },
            { name: 'active', type: 'boolean', description: 'Enable immediately', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['Create automation: when contact tagged VIP, send welcome email'],
        },
        {
          name: 'enable_automation',
          description: 'Activate a paused automation.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
          ],
          requiresApproval: false,
          examples: ['Enable flow abc123', 'Turn on the welcome automation'],
        },
        {
          name: 'disable_automation',
          description: 'Pause an active automation.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
          ],
          requiresApproval: false,
          examples: ['Disable flow abc123', 'Pause the follow-up automation'],
        },
        {
          name: 'trigger_flow',
          description: 'Manually fire a flow for a given contact.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'payload', type: 'object', description: 'Extra trigger payload', required: false },
          ],
          requiresApproval: false,
          examples: ['Run flow abc123 for contact def456', 'Manually trigger welcome flow for John'],
        },
        {
          name: 'delete_automation',
          description: 'Permanently remove an automation.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete flow abc123'],
        },
        {
          name: 'update_automation',
          description: 'Edit an existing automation.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
            { name: 'name', type: 'string', description: 'New name', required: false },
            { name: 'actions', type: 'array', description: 'Replace action sequence', required: false },
            { name: 'conditions', type: 'array', description: 'Replace conditions', required: false },
            { name: 'active', type: 'boolean', description: 'Enable/disable', required: false },
          ],
          requiresApproval: false,
          examples: ['Update flow abc123 actions', 'Rename automation to "Post-Sale Followup"'],
        },
        {
          name: 'clone_automation',
          description: 'Duplicate an automation as a starting point.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the source flow', required: true },
            { name: 'newName', type: 'string', description: 'Name for the clone', required: true },
          ],
          requiresApproval: false,
          examples: ['Clone flow abc123 as "Summer Variant"'],
        },
        {
          name: 'run_test',
          description: 'Execute a dry-run of a flow for validation.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
            { name: 'contactId', type: 'id', description: 'Test contact UUID', required: true },
          ],
          requiresApproval: false,
          examples: ['Test flow abc123 with contact def456'],
        },
      ],
      queries: [
        {
          name: 'get_flow_status',
          description: 'Check whether a flow is active and get run stats.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
          ],
          returns: 'FlowStatus',
          examples: ['Is flow abc123 active?', 'Show flow stats'],
        },
        {
          name: 'list_automations',
          description: 'List all automations with optional filter.',
          parameters: [
            { name: 'active', type: 'boolean', description: 'Filter by active state', required: false },
            { name: 'trigger', type: 'enum', description: 'Filter by trigger', enumValues: ['contact_created', 'contact_tagged', 'invoice_paid', 'booking_confirmed', 'form_submitted', 'timer', 'webhook', 'manual'], required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Automation[]',
          examples: ['List all active automations', 'Show timer-based flows'],
        },
        {
          name: 'get_flow_runs',
          description: 'Retrieve execution history for a flow.',
          parameters: [
            { name: 'flowId', type: 'id', description: 'UUID of the flow', required: true },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'FlowRun[]',
          examples: ['Show recent runs of flow abc123', 'Get execution history'],
        },
        {
          name: 'get_flow_analytics',
          description: 'Aggregate analytics across all flows.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'FlowAnalytics',
          examples: ['How are our automations performing?', 'Show flow analytics for this month'],
        },
      ],
    },

    // ── 7. AUTOPILOT ────────────────────────────────────────────────────────
    {
      module: 'autopilot',
      description: 'Autonomous task delegation, recurring loops, governance, and approval chains.',
      actions: [
        {
          name: 'get_tasks',
          description: 'List autopilot-managed tasks.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Task status', enumValues: ['pending', 'in_progress', 'completed', 'failed'], required: false },
            { name: 'assignedTo', type: 'id', description: 'Filter by assignee', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          requiresApproval: false,
          examples: ['What autopilot tasks are pending?', 'Show failed tasks'],
        },
        {
          name: 'create_task',
          description: 'Create a new autopilot task.',
          parameters: [
            { name: 'title', type: 'string', description: 'Task title', required: true },
            { name: 'description', type: 'string', description: 'Task details', required: false },
            { name: 'assignedTo', type: 'id', description: 'Assignee user ID', required: false },
            { name: 'priority', type: 'enum', description: 'Priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false, default: 'medium' },
            { name: 'dueDate', type: 'date', description: 'Due date', required: false },
            { name: 'automationId', type: 'id', description: 'Parent automation', required: false },
          ],
          requiresApproval: false,
          examples: ['Create autopilot task: Review overdue invoices', 'Assign task to check churn risk'],
        },
        {
          name: 'approve_task',
          description: 'Approve a task waiting for human sign-off.',
          parameters: [
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'notes', type: 'string', description: 'Approval notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Approve task abc123', 'Sign off on the invoice review'],
        },
        {
          name: 'reject_task',
          description: 'Reject a pending task.',
          parameters: [
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'reason', type: 'string', description: 'Rejection reason', required: false },
          ],
          requiresApproval: false,
          examples: ['Reject task abc123', 'Decline the proposed action'],
        },
        {
          name: 'enable_loop',
          description: 'Activate a recurring delegation loop.',
          parameters: [
            { name: 'loopId', type: 'id', description: 'UUID of the loop', required: true },
          ],
          requiresApproval: false,
          examples: ['Enable loop abc123', 'Start the daily check-in loop'],
        },
        {
          name: 'disable_loop',
          description: 'Pause a recurring delegation loop.',
          parameters: [
            { name: 'loopId', type: 'id', description: 'UUID of the loop', required: true },
          ],
          requiresApproval: false,
          examples: ['Disable loop abc123', 'Pause the weekly report loop'],
        },
        {
          name: 'complete_task',
          description: 'Mark an autopilot task as finished.',
          parameters: [
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'outcome', type: 'string', description: 'Result summary', required: false },
          ],
          requiresApproval: false,
          examples: ['Complete task abc123', 'Mark the review as done'],
        },
        {
          name: 'create_loop',
          description: 'Define a new recurring delegation loop.',
          parameters: [
            { name: 'name', type: 'string', description: 'Loop name', required: true },
            { name: 'frequency', type: 'enum', description: 'Recurrence', enumValues: ['hourly', 'daily', 'weekly', 'bi_weekly', 'monthly'], required: true },
            { name: 'taskTemplate', type: 'object', description: 'Task template', required: true },
            { name: 'conditions', type: 'array', description: 'Conditional guards', required: false },
            { name: 'active', type: 'boolean', description: 'Enable immediately', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['Create daily loop to check overdue invoices', 'Set up weekly report generation'],
        },
      ],
      queries: [
        {
          name: 'get_loop_status',
          description: 'Check status and next-run time of a loop.',
          parameters: [
            { name: 'loopId', type: 'id', description: 'UUID of the loop', required: true },
          ],
          returns: 'LoopStatus',
          examples: ['When does loop abc123 run next?', 'Check loop status'],
        },
        {
          name: 'list_loops',
          description: 'List all delegation loops.',
          parameters: [
            { name: 'active', type: 'boolean', description: 'Filter by state', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'DelegationLoop[]',
          examples: ['List all active loops', 'Show autopilot loops'],
        },
        {
          name: 'get_task_history',
          description: 'Retrieve completed task history.',
          parameters: [
            { name: 'loopId', type: 'id', description: 'Filter by loop', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Task[]',
          examples: ['Show completed tasks this week', 'Get task history for loop abc'],
        },
        {
          name: 'get_governance_report',
          description: 'Fetch autopilot governance and audit report.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'GovernanceReport',
          examples: ['Generate autopilot governance report', 'Show audit log for this month'],
        },
      ],
    },

    // ── 8. TEMPORAL ─────────────────────────────────────────────────────────
    {
      module: 'temporal',
      description: 'Long-term memory, context persistence, timeline reconstruction, and memory search.',
      actions: [
        {
          name: 'store_memory',
          description: 'Persist a memory entry for later recall.',
          parameters: [
            { name: 'key', type: 'string', description: 'Semantic lookup key', required: true },
            { name: 'value', type: 'object', description: 'Arbitrary JSON payload', required: true },
            { name: 'ttlDays', type: 'number', description: 'Expiry in days (0 = forever)', required: false, default: 0 },
            { name: 'tags', type: 'array', description: 'Searchable tags', required: false },
            { name: 'importance', type: 'enum', description: 'Memory importance', enumValues: ['low', 'medium', 'high', 'critical'], required: false, default: 'medium' },
          ],
          requiresApproval: false,
          examples: ['Store that John prefers email over calls', 'Remember the Q3 revenue target'],
        },
        {
          name: 'recall_memory',
          description: 'Fetch a specific memory by key.',
          parameters: [
            { name: 'key', type: 'string', description: 'Exact or partial key', required: true },
          ],
          requiresApproval: false,
          examples: ['What did we store about John?', 'Recall the Q3 revenue target'],
        },
        {
          name: 'delete_memory',
          description: 'Remove a memory entry.',
          parameters: [
            { name: 'memoryId', type: 'id', description: 'UUID of the memory', required: true },
          ],
          requiresApproval: false,
          examples: ['Delete memory abc123'],
        },
        {
          name: 'update_memory',
          description: 'Overwrite an existing memory.',
          parameters: [
            { name: 'memoryId', type: 'id', description: 'UUID of the memory', required: true },
            { name: 'value', type: 'object', description: 'New payload', required: true },
            { name: 'importance', type: 'enum', description: 'Updated importance', enumValues: ['low', 'medium', 'high', 'critical'], required: false },
          ],
          requiresApproval: false,
          examples: ['Update memory abc123 with new value'],
        },
        {
          name: 'tag_memory',
          description: 'Attach tags to a memory for better discoverability.',
          parameters: [
            { name: 'memoryId', type: 'id', description: 'UUID of the memory', required: true },
            { name: 'tags', type: 'array', description: 'Tags to add', required: true },
          ],
          requiresApproval: false,
          examples: ['Tag memory abc123 as "important"'],
        },
        {
          name: 'consolidate_memories',
          description: 'Merge related short-term memories into a long-term summary.',
          parameters: [
            { name: 'keys', type: 'array', description: 'Memory keys to consolidate', required: true },
            { name: 'summaryKey', type: 'string', description: 'New master key', required: true },
          ],
          requiresApproval: false,
          examples: ['Consolidate all John interactions into a profile summary'],
        },
      ],
      queries: [
        {
          name: 'search_memories',
          description: 'Search memories by key, tag, or semantic similarity.',
          parameters: [
            { name: 'query', type: 'string', description: 'Search text', required: true },
            { name: 'tags', type: 'array', description: 'Filter by tags', required: false },
            { name: 'importance', type: 'enum', description: 'Min importance', enumValues: ['low', 'medium', 'high', 'critical'], required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'Memory[]',
          examples: ['Search memories about revenue', 'Find critical memories tagged "decision"'],
        },
        {
          name: 'get_timeline',
          description: 'Reconstruct a chronological timeline of events.',
          parameters: [
            { name: 'entityType', type: 'enum', description: 'Entity type', enumValues: ['contact', 'business', 'user', 'automation'], required: true },
            { name: 'entityId', type: 'id', description: 'Entity UUID', required: true },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
          ],
          returns: 'TimelineEvent[]',
          examples: ['Show timeline for contact abc123', 'What happened this month?'],
        },
        {
          name: 'get_memory_stats',
          description: 'Get memory storage statistics.',
          parameters: [
            { name: 'tag', type: 'string', description: 'Filter by tag', required: false },
          ],
          returns: 'MemoryStats',
          examples: ['How many memories do we have?', 'Show memory statistics'],
        },
        {
          name: 'get_recent_memories',
          description: 'List recently stored memories.',
          parameters: [
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
            { name: 'importance', type: 'enum', description: 'Filter by importance', enumValues: ['low', 'medium', 'high', 'critical'], required: false },
          ],
          returns: 'Memory[]',
          examples: ['Show recent memories', 'List critical memories from today'],
        },
      ],
    },
];
