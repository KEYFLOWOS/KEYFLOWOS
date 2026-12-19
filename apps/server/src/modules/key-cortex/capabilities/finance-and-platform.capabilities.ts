import type { ModuleCapability } from '../key-cortex-connector.types';

export const FINANCE_AND_PLATFORM_CAPABILITIES: ModuleCapability[] = [
    // ── 16. FINANCE ─────────────────────────────────────────────────────────
    {
      module: 'finance',
      description: 'Financial management — expenses, budgets, tax categories, and financial reporting.',
      actions: [
        {
          name: 'record_expense',
          description: 'Log a business expense.',
          parameters: [
            { name: 'description', type: 'string', description: 'Expense description', required: true },
            { name: 'amount', type: 'number', description: 'Expense amount', required: true },
            { name: 'category', type: 'enum', description: 'Expense category', enumValues: ['office', 'travel', 'marketing', 'software', 'salaries', 'utilities', 'other'], required: true },
            { name: 'date', type: 'date', description: 'Expense date', required: false },
            { name: 'receiptUrl', type: 'string', description: 'Receipt image URL', required: false },
          ],
          requiresApproval: false,
          examples: ['Record $50 office supplies expense'],
        },
        {
          name: 'create_budget',
          description: 'Set a spending budget for a category.',
          parameters: [
            { name: 'category', type: 'enum', description: 'Budget category', enumValues: ['office', 'travel', 'marketing', 'software', 'salaries', 'utilities', 'other', 'overall'], required: true },
            { name: 'amount', type: 'number', description: 'Budget limit', required: true },
            { name: 'period', type: 'enum', description: 'Budget period', enumValues: ['weekly', 'monthly', 'quarterly', 'yearly'], required: true },
            { name: 'startDate', type: 'date', description: 'Budget start', required: true },
          ],
          requiresApproval: false,
          examples: ['Set monthly marketing budget to $2000'],
        },
        {
          name: 'update_budget',
          description: 'Modify an existing budget.',
          parameters: [
            { name: 'budgetId', type: 'id', description: 'UUID of the budget', required: true },
            { name: 'amount', type: 'number', description: 'New limit', required: false },
            { name: 'active', type: 'boolean', description: 'Enable/disable', required: false },
          ],
          requiresApproval: false,
          examples: ['Update budget abc123 to $3000'],
        },
        {
          name: 'delete_expense',
          description: 'Remove an expense record.',
          parameters: [
            { name: 'expenseId', type: 'id', description: 'UUID of the expense', required: true },
          ],
          requiresApproval: false,
          examples: ['Delete expense abc123'],
        },
        {
          name: 'categorize_transaction',
          description: 'Assign a category to an uncategorized transaction.',
          parameters: [
            { name: 'transactionId', type: 'id', description: 'UUID of the transaction', required: true },
            { name: 'category', type: 'enum', description: 'Category', enumValues: ['office', 'travel', 'marketing', 'software', 'salaries', 'utilities', 'other'], required: true },
          ],
          requiresApproval: false,
          examples: ['Categorize transaction abc as marketing'],
        },
        {
          name: 'generate_pnl',
          description: 'Generate a profit and loss statement.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'format', type: 'enum', description: 'Output format', enumValues: ['summary', 'detailed'], required: false, default: 'summary' },
          ],
          requiresApproval: false,
          examples: ['Generate P&L for this quarter'],
        },
      ],
      queries: [
        {
          name: 'get_expense_summary',
          description: 'Aggregate expenses by category for a period.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'ExpenseSummary',
          examples: ['Show expense summary for this month', 'How much did we spend?'],
        },
        {
          name: 'get_budget_status',
          description: 'Check budget utilization vs limits.',
          parameters: [
            { name: 'category', type: 'enum', description: 'Filter by category', enumValues: ['office', 'travel', 'marketing', 'software', 'salaries', 'utilities', 'other', 'overall'], required: false },
          ],
          returns: 'BudgetStatus[]',
          examples: ['Are we within budget?', 'Show budget status'],
        },
        {
          name: 'get_cashflow',
          description: 'Cash flow projection and history.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'CashFlow',
          examples: ['Show cash flow', 'What is our cash position?'],
        },
        {
          name: 'get_financial_health',
          description: 'Overall financial health score and metrics.',
          parameters: [],
          returns: 'FinancialHealth',
          examples: ['How is our financial health?', 'Show financial overview'],
        },
      ],
    },

    // ── 17. SETTINGS ────────────────────────────────────────────────────────
    {
      module: 'settings',
      description: 'Business settings — profile, branding, integrations, team, and permissions.',
      actions: [
        {
          name: 'update_business_profile',
          description: 'Update core business information.',
          parameters: [
            { name: 'name', type: 'string', description: 'Business name', required: false },
            { name: 'timezone', type: 'string', description: 'IANA timezone', required: false },
            { name: 'currency', type: 'string', description: 'ISO currency code', required: false },
            { name: 'industry', type: 'string', description: 'Industry vertical', required: false },
          ],
          requiresApproval: false,
          examples: ['Update business timezone to America/New_York'],
        },
        {
          name: 'update_branding',
          description: 'Update brand colors, logo, and email templates.',
          parameters: [
            { name: 'primaryColor', type: 'string', description: 'Hex primary color', required: false },
            { name: 'logoUrl', type: 'string', description: 'Logo image URL', required: false },
            { name: 'emailSignature', type: 'string', description: 'Default email signature', required: false },
          ],
          requiresApproval: false,
          examples: ['Update primary color to #FF5733'],
        },
        {
          name: 'add_team_member',
          description: 'Invite a new user to the business.',
          parameters: [
            { name: 'email', type: 'string', description: 'User email', required: true },
            { name: 'role', type: 'enum', description: 'Permission role', enumValues: ['owner', 'admin', 'manager', 'member', 'viewer'], required: true },
            { name: 'firstName', type: 'string', description: 'First name', required: false },
            { name: 'lastName', type: 'string', description: 'Last name', required: false },
          ],
          requiresApproval: false,
          examples: ['Invite john@example.com as admin'],
        },
        {
          name: 'remove_team_member',
          description: 'Revoke a user\'s access.',
          parameters: [
            { name: 'userId', type: 'id', description: 'UUID of the user', required: true },
          ],
          requiresApproval: true,
          examples: ['Remove user abc123 from team'],
        },
        {
          name: 'update_role',
          description: 'Change a team member\'s permission role.',
          parameters: [
            { name: 'userId', type: 'id', description: 'UUID of the user', required: true },
            { name: 'role', type: 'enum', description: 'New role', enumValues: ['owner', 'admin', 'manager', 'member', 'viewer'], required: true },
          ],
          requiresApproval: true,
          examples: ['Change user abc123 role to manager'],
        },
        {
          name: 'configure_integration',
          description: 'Enable or configure a third-party integration.',
          parameters: [
            { name: 'integration', type: 'enum', description: 'Integration key', enumValues: ['stripe', 'paypal', 'twilio', 'sendgrid', 'mailchimp', 'google_calendar', 'zoom', 'slack', 'zapier'], required: true },
            { name: 'config', type: 'object', description: 'Integration-specific config', required: true },
            { name: 'enabled', type: 'boolean', description: 'Enable/disable', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Configure Stripe integration', 'Enable Google Calendar sync'],
        },
      ],
      queries: [
        {
          name: 'get_business_profile',
          description: 'Fetch current business profile settings.',
          parameters: [],
          returns: 'BusinessProfile',
          examples: ['Show business profile', 'What is our business info?'],
        },
        {
          name: 'get_team_members',
          description: 'List all team members and their roles.',
          parameters: [
            { name: 'role', type: 'enum', description: 'Filter by role', enumValues: ['owner', 'admin', 'manager', 'member', 'viewer'], required: false },
            { name: 'activeOnly', type: 'boolean', description: 'Only active users', required: false, default: true },
          ],
          returns: 'TeamMember[]',
          examples: ['List team members', 'Who has admin access?'],
        },
        {
          name: 'get_integrations',
          description: 'List configured third-party integrations.',
          parameters: [
            { name: 'enabledOnly', type: 'boolean', description: 'Only active', required: false, default: true },
          ],
          returns: 'Integration[]',
          examples: ['What integrations are connected?', 'List active integrations'],
        },
        {
          name: 'get_permissions',
          description: 'Get role-based permission matrix.',
          parameters: [],
          returns: 'PermissionMatrix',
          examples: ['Show permission matrix', 'What can managers do?'],
        },
      ],
    },

    // ── 18. ACTIVITY ────────────────────────────────────────────────────────
    {
      module: 'activity',
      description: 'Activity logging, audit trails, recent actions, and system events.',
      actions: [
        {
          name: 'log_activity',
          description: 'Record a custom activity event.',
          parameters: [
            { name: 'entityType', type: 'enum', description: 'Entity type', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: true },
            { name: 'entityId', type: 'id', description: 'Entity UUID', required: true },
            { name: 'action', type: 'string', description: 'Action verb', required: true },
            { name: 'description', type: 'string', description: 'Human-readable description', required: false },
            { name: 'metadata', type: 'object', description: 'Extra context', required: false },
          ],
          requiresApproval: false,
          examples: ['Log that invoice abc was sent', 'Record contact creation event'],
        },
        {
          name: 'log_bulk_activity',
          description: 'Record multiple activity events at once.',
          parameters: [
            { name: 'events', type: 'array', description: 'Array of activity events', required: true },
          ],
          requiresApproval: false,
          examples: ['Log batch of campaign send events'],
        },
        {
          name: 'create_audit_note',
          description: 'Attach a manual audit note to an entity.',
          parameters: [
            { name: 'entityType', type: 'enum', description: 'Entity type', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: true },
            { name: 'entityId', type: 'id', description: 'Entity UUID', required: true },
            { name: 'note', type: 'string', description: 'Audit note text', required: true },
          ],
          requiresApproval: false,
          examples: ['Add audit note to contact abc123'],
        },
        {
          name: 'export_audit_log',
          description: 'Export audit trail for compliance.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'entityType', type: 'enum', description: 'Filter by entity', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: false },
            { name: 'format', type: 'enum', description: 'Export format', enumValues: ['csv', 'pdf', 'json'], required: false, default: 'csv' },
          ],
          requiresApproval: false,
          examples: ['Export audit log for January'],
        },
        {
          name: 'delete_old_logs',
          description: 'Purge activity logs older than a retention threshold.',
          parameters: [
            { name: 'olderThanDays', type: 'number', description: 'Retention in days', required: true },
            { name: 'entityType', type: 'enum', description: 'Filter by entity', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: false },
          ],
          requiresApproval: true,
          examples: ['Delete logs older than 365 days'],
        },
      ],
      queries: [
        {
          name: 'get_activity',
          description: 'Query activity log with filters.',
          parameters: [
            { name: 'entityType', type: 'enum', description: 'Filter by entity', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: false },
            { name: 'entityId', type: 'id', description: 'Filter by entity ID', required: false },
            { name: 'userId', type: 'id', description: 'Filter by actor', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'ActivityEntry[]',
          examples: ['Show activity log', 'What happened with contact abc?'],
        },
        {
          name: 'get_recent',
          description: 'Fetch the most recent activity across the business.',
          parameters: [
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
            { name: 'entityType', type: 'enum', description: 'Filter by entity', enumValues: ['contact', 'invoice', 'booking', 'project', 'task', 'automation', 'user'], required: false },
          ],
          returns: 'ActivityEntry[]',
          examples: ['What happened recently?', 'Show recent activity'],
        },
        {
          name: 'get_activity_stats',
          description: 'Aggregate activity statistics.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'groupBy', type: 'enum', description: 'Grouping', enumValues: ['hour', 'day', 'week', 'month'], required: false, default: 'day' },
          ],
          returns: 'ActivityStats',
          examples: ['Show activity stats', 'How active was the team this week?'],
        },
        {
          name: 'get_user_activity',
          description: 'Activity performed by a specific user.',
          parameters: [
            { name: 'userId', type: 'id', description: 'User UUID', required: true },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'ActivityEntry[]',
          examples: ['What did Jane do today?', 'Show user activity'],
        },
      ],
    },
];
