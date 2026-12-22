import type { ModuleCapability } from '../key-cortex-connector.types';

export const CONTENT_AND_COMMS_CAPABILITIES: ModuleCapability[] = [
    // ── 4. CONTENT ──────────────────────────────────────────────────────────
    {
      module: 'content',
      description: 'Blog posts, social publishing, email campaigns, SEO, and content calendars.',
      actions: [
        {
          name: 'create_post',
          description: 'Create a new content post or article.',
          parameters: [
            { name: 'title', type: 'string', description: 'Post title', required: true },
            { name: 'body', type: 'string', description: 'Post body (Markdown/HTML)', required: true },
            { name: 'platform', type: 'enum', description: 'Target platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter'], required: false, default: 'blog' },
            { name: 'status', type: 'enum', description: 'Publication status', enumValues: ['draft', 'scheduled', 'published'], required: false, default: 'draft' },
            { name: 'scheduledAt', type: 'date', description: 'Publish date-time', required: false },
            { name: 'tags', type: 'array', description: 'Content tags', required: false },
            { name: 'seoTitle', type: 'string', description: 'SEO meta title', required: false },
            { name: 'seoDescription', type: 'string', description: 'SEO meta description', required: false },
          ],
          requiresApproval: false,
          examples: ['Write a blog post about productivity tips', 'Create a Facebook post announcing our sale'],
        },
        {
          name: 'schedule_post',
          description: 'Schedule an existing draft post for future publication.',
          parameters: [
            { name: 'postId', type: 'id', description: 'UUID of the post', required: true },
            { name: 'scheduledAt', type: 'date', description: 'ISO publish datetime', required: true },
            { name: 'platform', type: 'enum', description: 'Override platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter'], required: false },
          ],
          requiresApproval: false,
          examples: ['Schedule post abc123 for Friday 9am', 'Publish the draft tomorrow morning'],
        },
        {
          name: 'publish_post',
          description: 'Immediately publish a draft post.',
          parameters: [
            { name: 'postId', type: 'id', description: 'UUID of the post', required: true },
          ],
          requiresApproval: false,
          examples: ['Publish post abc123 now', 'Go live with the announcement'],
        },
        {
          name: 'create_campaign',
          description: 'Create an email marketing campaign.',
          parameters: [
            { name: 'name', type: 'string', description: 'Campaign name', required: true },
            { name: 'subject', type: 'string', description: 'Email subject line', required: true },
            { name: 'body', type: 'string', description: 'Email HTML body', required: true },
            { name: 'segment', type: 'string', description: 'Target segment/tag', required: false },
            { name: 'scheduledAt', type: 'date', description: 'Send date-time', required: false },
          ],
          requiresApproval: false,
          examples: ['Create campaign "Summer Sale"', 'Build newsletter for this week'],
        },
        {
          name: 'send_campaign',
          description: 'Dispatch an email campaign to its segment.',
          parameters: [
            { name: 'campaignId', type: 'id', description: 'UUID of the campaign', required: true },
            { name: 'testOnly', type: 'boolean', description: 'Send test to preview list', required: false, default: false },
          ],
          requiresApproval: true,
          examples: ['Send campaign abc123', 'Launch the summer sale email'],
        },
        {
          name: 'generate_content',
          description: 'Use AI to generate a content draft.',
          parameters: [
            { name: 'topic', type: 'string', description: 'Content topic or prompt', required: true },
            { name: 'platform', type: 'enum', description: 'Target platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter', 'email'], required: true },
            { name: 'tone', type: 'enum', description: 'Writing tone', enumValues: ['professional', 'casual', 'witty', 'persuasive', 'educational'], required: false, default: 'professional' },
            { name: 'length', type: 'enum', description: 'Approximate length', enumValues: ['short', 'medium', 'long'], required: false, default: 'medium' },
          ],
          requiresApproval: false,
          examples: ['Generate a blog post about AI in small business', 'Write a casual Instagram caption about our launch'],
        },
        {
          name: 'update_post',
          description: 'Edit an existing post.',
          parameters: [
            { name: 'postId', type: 'id', description: 'UUID of the post', required: true },
            { name: 'title', type: 'string', description: 'New title', required: false },
            { name: 'body', type: 'string', description: 'New body', required: false },
            { name: 'status', type: 'enum', description: 'New status', enumValues: ['draft', 'scheduled', 'published'], required: false },
          ],
          requiresApproval: false,
          examples: ['Update post abc123 title', 'Edit the blog draft'],
        },
        {
          name: 'delete_post',
          description: 'Remove a post permanently.',
          parameters: [
            { name: 'postId', type: 'id', description: 'UUID of the post', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete post abc123'],
        },
      ],
      queries: [
        {
          name: 'get_content_calendar',
          description: 'Retrieve scheduled posts for a date range.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'platform', type: 'enum', description: 'Filter by platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter'], required: false },
          ],
          returns: 'Post[]',
          examples: ['What content is scheduled this week?', 'Show me the social calendar'],
        },
        {
          name: 'get_campaign_performance',
          description: 'Fetch open/click metrics for a campaign.',
          parameters: [
            { name: 'campaignId', type: 'id', description: 'UUID of the campaign', required: true },
          ],
          returns: 'CampaignMetrics',
          examples: ['How did the summer sale campaign perform?', 'Show campaign stats'],
        },
        {
          name: 'get_recent_posts',
          description: 'List recently created or published posts.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Filter by status', enumValues: ['draft', 'scheduled', 'published'], required: false },
            { name: 'platform', type: 'enum', description: 'Filter by platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter'], required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'Post[]',
          examples: ['Show recent blog posts', 'List published Instagram posts'],
        },
        {
          name: 'get_drafts',
          description: 'List all unpublished draft posts.',
          parameters: [
            { name: 'platform', type: 'enum', description: 'Filter by platform', enumValues: ['blog', 'facebook', 'instagram', 'linkedin', 'twitter'], required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Post[]',
          examples: ['Show my drafts', 'List unfinished blog posts'],
        },
      ],
    },

    // ── 5. COMMUNICATIONS ───────────────────────────────────────────────────
    {
      module: 'communications',
      description: 'SMS, email, WhatsApp, templates, conversations, and delivery tracking.',
      actions: [
        {
          name: 'send_message',
          description: 'Send a message via the chosen channel.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the recipient', required: true },
            { name: 'channel', type: 'enum', description: 'Delivery channel', enumValues: ['sms', 'email', 'whatsapp'], required: true },
            { name: 'body', type: 'string', description: 'Message body', required: true },
            { name: 'templateId', type: 'id', description: 'Template to use', required: false },
            { name: 'attachments', type: 'array', description: 'File URLs', required: false },
            { name: 'scheduledAt', type: 'date', description: 'Deferred send time', required: false },
          ],
          requiresApproval: false,
          examples: ['Send SMS to John: Your appointment is confirmed', 'Email Jane the invoice'],
        },
        {
          name: 'send_whatsapp',
          description: 'Send a WhatsApp message to a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the recipient', required: true },
            { name: 'body', type: 'string', description: 'Message text', required: true },
            { name: 'templateId', type: 'id', description: 'WhatsApp template ID', required: false },
          ],
          requiresApproval: false,
          examples: ['WhatsApp John his tracking number', 'Send Jane a reminder on WhatsApp'],
        },
        {
          name: 'send_email',
          description: 'Send an email to a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the recipient', required: true },
            { name: 'subject', type: 'string', description: 'Email subject', required: true },
            { name: 'body', type: 'string', description: 'Email HTML/text body', required: true },
            { name: 'attachments', type: 'array', description: 'File URLs', required: false },
          ],
          requiresApproval: false,
          examples: ['Email John the proposal', 'Send welcome email to Jane'],
        },
        {
          name: 'create_template',
          description: 'Create a reusable message template.',
          parameters: [
            { name: 'name', type: 'string', description: 'Template name', required: true },
            { name: 'channel', type: 'enum', description: 'Channel', enumValues: ['sms', 'email', 'whatsapp'], required: true },
            { name: 'subject', type: 'string', description: 'Subject line (email only)', required: false },
            { name: 'body', type: 'string', description: 'Template body with {{placeholders}}', required: true },
            { name: 'variables', type: 'array', description: 'Variable names used', required: false },
          ],
          requiresApproval: false,
          examples: ['Create SMS template "appointment_reminder"', 'Build email template for invoices'],
        },
        {
          name: 'get_conversation',
          description: 'Retrieve message thread with a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'channel', type: 'enum', description: 'Filter by channel', enumValues: ['sms', 'email', 'whatsapp', 'all'], required: false, default: 'all' },
            { name: 'limit', type: 'number', description: 'Messages to fetch', required: false, default: 50 },
          ],
          requiresApproval: false,
          examples: ['Show conversation with John', 'Get WhatsApp history with Jane'],
        },
        {
          name: 'send_broadcast',
          description: 'Send a message to a segment or tag group.',
          parameters: [
            { name: 'segment', type: 'string', description: 'Tag or segment name', required: true },
            { name: 'channel', type: 'enum', description: 'Channel', enumValues: ['sms', 'email', 'whatsapp'], required: true },
            { name: 'body', type: 'string', description: 'Message body', required: true },
            { name: 'templateId', type: 'id', description: 'Template', required: false },
          ],
          requiresApproval: true,
          examples: ['Broadcast sale announcement to all customers', 'Send reminder SMS to VIP tag'],
        },
        {
          name: 'mark_read',
          description: 'Mark conversation messages as read.',
          parameters: [
            { name: 'conversationId', type: 'id', description: 'UUID of the conversation', required: true },
          ],
          requiresApproval: false,
          examples: ['Mark conversation abc123 as read'],
        },
        {
          name: 'archive_conversation',
          description: 'Archive a completed conversation.',
          parameters: [
            { name: 'conversationId', type: 'id', description: 'UUID of the conversation', required: true },
          ],
          requiresApproval: false,
          examples: ['Archive conversation with John'],
        },
        {
          name: 'send_reply',
          description: 'Reply within an existing conversation thread.',
          parameters: [
            { name: 'conversationId', type: 'id', description: 'UUID of the conversation', required: true },
            { name: 'body', type: 'string', description: 'Reply text', required: true },
            { name: 'attachments', type: 'array', description: 'File URLs', required: false },
          ],
          requiresApproval: false,
          examples: ['Reply to conversation abc123: Sounds great!', 'Respond to John in thread'],
        },
        {
          name: 'delete_template',
          description: 'Remove a message template.',
          parameters: [
            { name: 'templateId', type: 'id', description: 'UUID of the template', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete template abc123'],
        },
      ],
      queries: [
        {
          name: 'get_unread_count',
          description: 'Count unread messages across all conversations.',
          parameters: [
            { name: 'channel', type: 'enum', description: 'Filter by channel', enumValues: ['sms', 'email', 'whatsapp', 'all'], required: false, default: 'all' },
          ],
          returns: 'number',
          examples: ['How many unread messages?', 'Count unread WhatsApp messages'],
        },
        {
          name: 'get_recent_conversations',
          description: 'List recently active conversations.',
          parameters: [
            { name: 'channel', type: 'enum', description: 'Filter by channel', enumValues: ['sms', 'email', 'whatsapp', 'all'], required: false, default: 'all' },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
            { name: 'unreadOnly', type: 'boolean', description: 'Only unread', required: false, default: false },
          ],
          returns: 'Conversation[]',
          examples: ['Show recent conversations', 'List unread message threads'],
        },
        {
          name: 'get_templates',
          description: 'List saved message templates.',
          parameters: [
            { name: 'channel', type: 'enum', description: 'Filter by channel', enumValues: ['sms', 'email', 'whatsapp'], required: false },
            { name: 'search', type: 'string', description: 'Name search', required: false },
          ],
          returns: 'Template[]',
          examples: ['List all SMS templates', 'Show email templates'],
        },
        {
          name: 'get_delivery_status',
          description: 'Check delivery/read receipts for a message.',
          parameters: [
            { name: 'messageId', type: 'id', description: 'UUID of the message', required: true },
          ],
          returns: 'DeliveryStatus',
          examples: ['Was the message delivered?', 'Check status of message abc123'],
        },
        {
          name: 'get_conversation_analytics',
          description: 'Aggregate conversation metrics for a period.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'ConversationAnalytics',
          examples: ['How many conversations this month?', 'Show messaging stats'],
        },
      ],
    },

    // ── 9. INBOX ────────────────────────────────────────────────────────────
    {
      module: 'inbox',
      description: 'Unified inbox — threads, priority inbox, message classification, and intelligence reports.',
      actions: [
        {
          name: 'get_threads',
          description: 'Retrieve conversation threads with filtering.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Thread status', enumValues: ['open', 'closed', 'snoozed', 'archived'], required: false },
            { name: 'priority', type: 'enum', description: 'Priority filter', enumValues: ['low', 'medium', 'high', 'urgent'], required: false },
            { name: 'assignedTo', type: 'id', description: 'Assigned user', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          requiresApproval: false,
          examples: ['Show open inbox threads', 'List urgent threads assigned to me'],
        },
        {
          name: 'send_reply',
          description: 'Reply within a thread.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
            { name: 'body', type: 'string', description: 'Reply text', required: true },
            { name: 'channel', type: 'enum', description: 'Reply channel', enumValues: ['sms', 'email', 'whatsapp'], required: false },
            { name: 'attachments', type: 'array', description: 'File URLs', required: false },
          ],
          requiresApproval: false,
          examples: ['Reply to thread abc123: Thanks for reaching out!', 'Respond in thread'],
        },
        {
          name: 'classify_message',
          description: 'Classify a message by intent and priority.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
            { name: 'intent', type: 'enum', description: 'Classified intent', enumValues: ['sales', 'support', 'billing', 'general', 'urgent', 'spam'], required: true },
            { name: 'priority', type: 'enum', description: 'Assigned priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: true },
            { name: 'assignTo', type: 'id', description: 'Auto-assign user', required: false },
          ],
          requiresApproval: false,
          examples: ['Classify thread abc123 as sales priority high'],
        },
        {
          name: 'close_thread',
          description: 'Mark a thread as resolved and archive it.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
            { name: 'resolution', type: 'string', description: 'Resolution notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Close thread abc123', 'Resolve and archive thread'],
        },
        {
          name: 'snooze_thread',
          description: 'Defer a thread to a later time.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
            { name: 'until', type: 'date', description: 'Snooze until', required: true },
            { name: 'reason', type: 'string', description: 'Snooze reason', required: false },
          ],
          requiresApproval: false,
          examples: ['Snooze thread abc123 until tomorrow', 'Defer to next week'],
        },
        {
          name: 'assign_thread',
          description: 'Assign a thread to a team member.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
            { name: 'userId', type: 'id', description: 'Assignee user ID', required: true },
          ],
          requiresApproval: false,
          examples: ['Assign thread abc123 to Jane', 'Hand off to support team'],
        },
        {
          name: 'get_intelligence_report',
          description: 'Generate an AI analysis of a conversation thread.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
          ],
          requiresApproval: false,
          examples: ['Analyze thread abc123', 'Get intelligence on this conversation'],
        },
        {
          name: 'merge_threads',
          description: 'Combine duplicate threads from the same contact.',
          parameters: [
            { name: 'masterThreadId', type: 'id', description: 'Thread to keep', required: true },
            { name: 'duplicateThreadId', type: 'id', description: 'Thread to merge', required: true },
          ],
          requiresApproval: false,
          examples: ['Merge thread abc into def'],
        },
      ],
      queries: [
        {
          name: 'get_unread_threads',
          description: 'Count unread or unhandled threads.',
          parameters: [
            { name: 'priority', type: 'enum', description: 'Filter by priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false },
          ],
          returns: 'Thread[]',
          examples: ['How many unread threads?', 'Show urgent unread threads'],
        },
        {
          name: 'get_thread_details',
          description: 'Fetch full message history of a thread.',
          parameters: [
            { name: 'threadId', type: 'id', description: 'UUID of the thread', required: true },
          ],
          returns: 'Thread',
          examples: ['Show thread abc123 details', 'Get full conversation'],
        },
        {
          name: 'get_inbox_summary',
          description: 'High-level inbox metrics dashboard.',
          parameters: [],
          returns: 'InboxSummary',
          examples: ['Inbox summary', 'How does the inbox look?'],
        },
        {
          name: 'get_classification_stats',
          description: 'Message classification distribution.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'ClassificationStats',
          examples: ['Show classification stats', 'How many sales inquiries this week?'],
        },
        {
          name: 'get_response_times',
          description: 'Average response time analytics.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'ResponseTimeMetrics',
          examples: ['What is our average response time?', 'Show response time trends'],
        },
      ],
    },
];
