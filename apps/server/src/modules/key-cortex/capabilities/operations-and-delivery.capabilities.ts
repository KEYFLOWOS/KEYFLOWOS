import type { ModuleCapability } from '../key-cortex-connector.types';

export const OPERATIONS_AND_DELIVERY_CAPABILITIES: ModuleCapability[] = [
    // ── 12. NOTIFICATIONS ───────────────────────────────────────────────────
    {
      module: 'notifications',
      description: 'Push notifications, alerts, email digests, and notification preferences.',
      actions: [
        {
          name: 'send_notification',
          description: 'Send an in-app push notification.',
          parameters: [
            { name: 'userId', type: 'id', description: 'Target user', required: true },
            { name: 'title', type: 'string', description: 'Notification title', required: true },
            { name: 'body', type: 'string', description: 'Notification body', required: true },
            { name: 'actionUrl', type: 'string', description: 'Deep link URL', required: false },
            { name: 'priority', type: 'enum', description: 'Priority', enumValues: ['low', 'normal', 'high', 'urgent'], required: false, default: 'normal' },
          ],
          requiresApproval: false,
          examples: ['Notify Jane about the new lead', 'Send urgent notification about overdue invoice'],
        },
        {
          name: 'create_alert',
          description: 'Create a persistent alert or reminder.',
          parameters: [
            { name: 'title', type: 'string', description: 'Alert title', required: true },
            { name: 'description', type: 'string', description: 'Alert details', required: false },
            { name: 'severity', type: 'enum', description: 'Alert severity', enumValues: ['info', 'warning', 'critical'], required: false, default: 'info' },
            { name: 'entityType', type: 'string', description: 'Related entity type', required: false },
            { name: 'entityId', type: 'id', description: 'Related entity ID', required: false },
          ],
          requiresApproval: false,
          examples: ['Create alert: 3 invoices overdue', 'Set warning alert for low inventory'],
        },
        {
          name: 'dismiss_alert',
          description: 'Mark an alert as acknowledged.',
          parameters: [
            { name: 'alertId', type: 'id', description: 'UUID of the alert', required: true },
            { name: 'notes', type: 'string', description: 'Dismissal notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Dismiss alert abc123', 'Acknowledge the warning'],
        },
        {
          name: 'send_digest',
          description: 'Send a summary digest email to users.',
          parameters: [
            { name: 'userId', type: 'id', description: 'Target user', required: false },
            { name: 'period', type: 'enum', description: 'Digest period', enumValues: ['daily', 'weekly', 'monthly'], required: true },
            { name: 'sections', type: 'array', description: 'Sections to include', required: false },
          ],
          requiresApproval: false,
          examples: ['Send daily digest to Jane', 'Email weekly summary'],
        },
        {
          name: 'update_preferences',
          description: 'Update notification channel preferences.',
          parameters: [
            { name: 'userId', type: 'id', description: 'Target user', required: true },
            { name: 'channel', type: 'enum', description: 'Channel', enumValues: ['push', 'email', 'sms', 'in_app'], required: true },
            { name: 'enabled', type: 'boolean', description: 'Enable/disable', required: true },
            { name: 'categories', type: 'array', description: 'Categories affected', required: false },
          ],
          requiresApproval: false,
          examples: ['Enable email notifications for Jane', 'Turn off SMS alerts'],
        },
        {
          name: 'broadcast_alert',
          description: 'Send an alert to all business users.',
          parameters: [
            { name: 'title', type: 'string', description: 'Alert title', required: true },
            { name: 'body', type: 'string', description: 'Alert body', required: true },
            { name: 'severity', type: 'enum', description: 'Severity', enumValues: ['info', 'warning', 'critical'], required: false, default: 'info' },
          ],
          requiresApproval: true,
          examples: ['Broadcast critical alert: System maintenance tonight'],
        },
      ],
      queries: [
        {
          name: 'get_alerts',
          description: 'List active alerts with optional filtering.',
          parameters: [
            { name: 'severity', type: 'enum', description: 'Filter severity', enumValues: ['info', 'warning', 'critical'], required: false },
            { name: 'acknowledged', type: 'boolean', description: 'Include dismissed', required: false, default: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Alert[]',
          examples: ['Show active alerts', 'List critical alerts'],
        },
        {
          name: 'get_notification_history',
          description: 'Retrieve past notifications sent.',
          parameters: [
            { name: 'userId', type: 'id', description: 'Filter by user', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Notification[]',
          examples: ['Show notification history', 'List recent notifications'],
        },
        {
          name: 'get_user_preferences',
          description: 'Fetch notification preferences for a user.',
          parameters: [
            { name: 'userId', type: 'id', description: 'User ID', required: true },
          ],
          returns: 'NotificationPreferences',
          examples: ['Get Jane notification preferences'],
        },
        {
          name: 'get_alert_stats',
          description: 'Alert volume and resolution statistics.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'AlertStats',
          examples: ['How many alerts this week?', 'Show alert statistics'],
        },
      ],
    },

    // ── 13. PROJECTS ────────────────────────────────────────────────────────
    {
      module: 'projects',
      description: 'Project management — projects, milestones, tasks, timelines, and resource allocation.',
      actions: [
        {
          name: 'create_project',
          description: 'Create a new project.',
          parameters: [
            { name: 'name', type: 'string', description: 'Project name', required: true },
            { name: 'description', type: 'string', description: 'Project description', required: false },
            { name: 'contactId', type: 'id', description: 'Related client', required: false },
            { name: 'dueDate', type: 'date', description: 'Target completion date', required: false },
            { name: 'priority', type: 'enum', description: 'Priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false, default: 'medium' },
            { name: 'assigneeId', type: 'id', description: 'Project owner', required: false },
          ],
          requiresApproval: false,
          examples: ['Create project "Website Redesign"', 'Start project for Acme Corp'],
        },
        {
          name: 'add_task',
          description: 'Add a task to a project.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
            { name: 'title', type: 'string', description: 'Task title', required: true },
            { name: 'description', type: 'string', description: 'Task details', required: false },
            { name: 'assigneeId', type: 'id', description: 'Assigned user', required: false },
            { name: 'dueDate', type: 'date', description: 'Due date', required: false },
            { name: 'priority', type: 'enum', description: 'Priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false, default: 'medium' },
          ],
          requiresApproval: false,
          examples: ['Add task "Design homepage" to project abc', 'Create task for John in website project'],
        },
        {
          name: 'update_task',
          description: 'Edit a project task.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'title', type: 'string', description: 'New title', required: false },
            { name: 'status', type: 'enum', description: 'New status', enumValues: ['todo', 'in_progress', 'review', 'done', 'blocked'], required: false },
            { name: 'assigneeId', type: 'id', description: 'Reassign', required: false },
            { name: 'dueDate', type: 'date', description: 'New due date', required: false },
          ],
          requiresApproval: false,
          examples: ['Update task abc to in_progress', 'Reassign task to Jane'],
        },
        {
          name: 'complete_task',
          description: 'Mark a project task as done.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'notes', type: 'string', description: 'Completion notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Mark task abc as complete', 'Finish the homepage design task'],
        },
        {
          name: 'delete_project',
          description: 'Remove a project and its tasks.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete project abc123'],
        },
        {
          name: 'add_milestone',
          description: 'Add a milestone to a project timeline.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
            { name: 'name', type: 'string', description: 'Milestone name', required: true },
            { name: 'dueDate', type: 'date', description: 'Target date', required: true },
            { name: 'description', type: 'string', description: 'Milestone details', required: false },
          ],
          requiresApproval: false,
          examples: ['Add milestone "Beta Launch" to project abc'],
        },
        {
          name: 'complete_milestone',
          description: 'Mark a milestone as achieved.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
            { name: 'milestoneId', type: 'id', description: 'UUID of the milestone', required: true },
            { name: 'notes', type: 'string', description: 'Completion notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Complete milestone abc in project def'],
        },
        {
          name: 'archive_project',
          description: 'Archive a completed project.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
          ],
          requiresApproval: false,
          examples: ['Archive project abc123'],
        },
      ],
      queries: [
        {
          name: 'get_projects',
          description: 'List projects with optional filters.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Filter status', enumValues: ['active', 'completed', 'archived', 'all'], required: false, default: 'active' },
            { name: 'priority', type: 'enum', description: 'Filter priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false },
            { name: 'assigneeId', type: 'id', description: 'Filter by owner', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Project[]',
          examples: ['List active projects', 'Show high-priority projects'],
        },
        {
          name: 'get_project_details',
          description: 'Fetch full project with tasks and milestones.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
          ],
          returns: 'ProjectDetails',
          examples: ['Show project abc123 details', 'Get project overview'],
        },
        {
          name: 'get_overdue_tasks',
          description: 'List overdue tasks across projects.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'Filter by project', required: false },
            { name: 'assigneeId', type: 'id', description: 'Filter by assignee', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Task[]',
          examples: ['What tasks are overdue?', 'Show overdue items for John'],
        },
        {
          name: 'get_project_timeline',
          description: 'Visual timeline of project milestones and tasks.',
          parameters: [
            { name: 'projectId', type: 'id', description: 'UUID of the project', required: true },
          ],
          returns: 'TimelineEntry[]',
          examples: ['Show timeline for project abc', 'What is the project schedule?'],
        },
      ],
    },

    // ── 14. SOCIAL ──────────────────────────────────────────────────────────
    {
      module: 'social',
      description: 'Social media management — accounts, posts, engagement, and audience analytics.',
      actions: [
        {
          name: 'connect_account',
          description: 'Link a social media account.',
          parameters: [
            { name: 'platform', type: 'enum', description: 'Social platform', enumValues: ['facebook', 'instagram', 'twitter', 'linkedin', 'tiktok', 'youtube'], required: true },
            { name: 'handle', type: 'string', description: 'Account handle', required: true },
            { name: 'accessToken', type: 'string', description: 'OAuth token', required: true },
          ],
          requiresApproval: false,
          examples: ['Connect Facebook page @acme', 'Link Instagram account'],
        },
        {
          name: 'disconnect_account',
          description: 'Unlink a connected social account.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'UUID of the connected account', required: true },
          ],
          requiresApproval: false,
          examples: ['Disconnect account abc123'],
        },
        {
          name: 'schedule_social_post',
          description: 'Queue a post for a social platform.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'UUID of the social account', required: true },
            { name: 'body', type: 'string', description: 'Post content', required: true },
            { name: 'mediaUrls', type: 'array', description: 'Attached media', required: false },
            { name: 'scheduledAt', type: 'date', description: 'Publish time', required: true },
          ],
          requiresApproval: false,
          examples: ['Schedule Instagram post for tomorrow 10am'],
        },
        {
          name: 'publish_now',
          description: 'Immediately publish to a social platform.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'UUID of the social account', required: true },
            { name: 'body', type: 'string', description: 'Post content', required: true },
            { name: 'mediaUrls', type: 'array', description: 'Attached media', required: false },
          ],
          requiresApproval: false,
          examples: ['Post to Facebook now', 'Tweet this message'],
        },
        {
          name: 'reply_to_comment',
          description: 'Respond to a comment on a social post.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'UUID of the social account', required: true },
            { name: 'postId', type: 'string', description: 'Platform post ID', required: true },
            { name: 'commentId', type: 'string', description: 'Platform comment ID', required: true },
            { name: 'reply', type: 'string', description: 'Reply text', required: true },
          ],
          requiresApproval: false,
          examples: ['Reply to comment on Facebook post'],
        },
        {
          name: 'delete_social_post',
          description: 'Remove a published social post.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'UUID of the social account', required: true },
            { name: 'postId', type: 'string', description: 'Platform post ID', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete the Facebook post'],
        },
      ],
      queries: [
        {
          name: 'get_connected_accounts',
          description: 'List linked social media accounts.',
          parameters: [
            { name: 'platform', type: 'enum', description: 'Filter by platform', enumValues: ['facebook', 'instagram', 'twitter', 'linkedin', 'tiktok', 'youtube'], required: false },
          ],
          returns: 'SocialAccount[]',
          examples: ['List connected social accounts', 'Show Facebook pages'],
        },
        {
          name: 'get_scheduled_posts',
          description: 'View upcoming scheduled social posts.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'Filter by account', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
          ],
          returns: 'ScheduledPost[]',
          examples: ['Show scheduled posts', 'What is posting this week?'],
        },
        {
          name: 'get_engagement_stats',
          description: 'Aggregate engagement metrics.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'Filter by account', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'EngagementStats',
          examples: ['Show engagement stats', 'How are our posts performing?'],
        },
        {
          name: 'get_follower_growth',
          description: 'Track follower/subscriber growth over time.',
          parameters: [
            { name: 'accountId', type: 'id', description: 'Filter by account', required: false },
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'FollowerGrowth[]',
          examples: ['Show follower growth', 'How many new followers this month?'],
        },
      ],
    },
];
