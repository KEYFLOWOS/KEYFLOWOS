import type { KeyConnectorProviderDef } from '../../key-connector.types';

/** External OAuth/API provider catalog (16 providers, DM-05). */
export function registerExternalProviderCatalog(
  register: (def: KeyConnectorProviderDef) => void,
): void {
    // ── Google ecosystem ──
    register({
      key: 'google_forms',
      name: 'Google Forms',
      category: 'google',
      description:
        'Create, manage, and collect responses from Google Forms. Sync form submissions into KeyFlowOS.',
      authType: 'oauth2',
      icon: 'google-forms',
      scopes: [
        'https://www.googleapis.com/auth/forms',
        'https://www.googleapis.com/auth/forms.responses.readonly',
        'https://www.googleapis.com/auth/drive.readonly',
      ],
      capabilities: [
        { type: 'read', resource: 'form', description: 'Read form metadata' },
        {
          type: 'read',
          resource: 'response',
          description: 'Read form responses',
        },
        {
          type: 'sync',
          resource: 'response',
          description: 'Sync form responses into KeyFlowOS',
        },
        {
          type: 'webhook',
          resource: 'response',
          description: 'Receive real-time form submission events',
        },
      ],
      configSchema: [
        {
          key: 'formId',
          label: 'Form ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: limit to a specific form',
        },
        {
          key: 'syncMode',
          label: 'Sync Mode',
          type: 'select',
          required: true,
          options: ['incremental', 'full'],
        },
      ],
    });

    register({
      key: 'google_contacts',
      name: 'Google Contacts',
      category: 'google',
      description:
        'Two-way sync with Google Contacts. Import, update, and manage contacts.',
      authType: 'oauth2',
      icon: 'google-contacts',
      scopes: [
        'https://www.googleapis.com/auth/contacts',
        'https://www.googleapis.com/auth/contacts.readonly',
      ],
      capabilities: [
        {
          type: 'read',
          resource: 'contact',
          description: 'Read contact records',
        },
        {
          type: 'write',
          resource: 'contact',
          description: 'Create and update contacts',
        },
        {
          type: 'sync',
          resource: 'contact',
          description: 'Two-way contact sync',
        },
        {
          type: 'ai_query',
          resource: 'contact',
          description: 'Query contacts via AI',
        },
      ],
      configSchema: [
        {
          key: 'syncDirection',
          label: 'Sync Direction',
          type: 'select',
          required: true,
          options: ['inbound', 'outbound', 'bidirectional'],
        },
        {
          key: 'groupFilter',
          label: 'Contact Group Filter',
          type: 'string',
          required: false,
          placeholder: 'Optional: sync only a specific group',
        },
      ],
    });

    register({
      key: 'google_business',
      name: 'Google Business Profile',
      category: 'google',
      description:
        'Manage your Google Business Profile: reviews, posts, insights, and location data.',
      authType: 'oauth2',
      icon: 'google-business',
      scopes: [
        'https://www.googleapis.com/auth/business.manage',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
      capabilities: [
        {
          type: 'read',
          resource: 'review',
          description: 'Read customer reviews',
        },
        {
          type: 'write',
          resource: 'review_reply',
          description: 'Reply to reviews',
        },
        {
          type: 'read',
          resource: 'insight',
          description: 'Read business insights',
        },
        {
          type: 'sync',
          resource: 'review',
          description: 'Sync reviews into KeyFlowOS',
        },
        {
          type: 'ai_action',
          resource: 'review_reply',
          description: 'AI-generated review replies',
        },
      ],
      configSchema: [
        {
          key: 'locationId',
          label: 'Location ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: specific location',
        },
        {
          key: 'autoReply',
          label: 'Enable Auto-Reply',
          type: 'boolean',
          required: true,
        },
      ],
    });

    register({
      key: 'google_calendar',
      name: 'Google Calendar',
      category: 'google',
      description:
        'Sync events, create bookings, and manage calendar availability.',
      authType: 'oauth2',
      icon: 'google-calendar',
      scopes: [
        'https://www.googleapis.com/auth/calendar',
        'https://www.googleapis.com/auth/calendar.events',
      ],
      capabilities: [
        {
          type: 'read',
          resource: 'event',
          description: 'Read calendar events',
        },
        {
          type: 'write',
          resource: 'event',
          description: 'Create and update events',
        },
        {
          type: 'sync',
          resource: 'event',
          description: 'Sync calendar events',
        },
        {
          type: 'ai_action',
          resource: 'event',
          description: 'AI scheduling assistant',
        },
      ],
      configSchema: [
        {
          key: 'calendarId',
          label: 'Calendar ID',
          type: 'string',
          required: false,
          placeholder: 'primary',
        },
        {
          key: 'syncDirection',
          label: 'Sync Direction',
          type: 'select',
          required: true,
          options: ['inbound', 'outbound', 'bidirectional'],
        },
      ],
    });

    register({
      key: 'google_drive',
      name: 'Google Drive',
      category: 'google',
      description:
        'Access, store, and manage files in Google Drive. Upload attachments and backups.',
      authType: 'oauth2',
      icon: 'google-drive',
      scopes: [
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/drive.file',
      ],
      capabilities: [
        {
          type: 'read',
          resource: 'file',
          description: 'Read file metadata and content',
        },
        {
          type: 'write',
          resource: 'file',
          description: 'Upload and update files',
        },
        {
          type: 'sync',
          resource: 'file',
          description: 'Sync file references',
        },
      ],
      configSchema: [
        {
          key: 'folderId',
          label: 'Root Folder ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: limit to a folder',
        },
      ],
    });

    // ── Microsoft / Outlook ──
    register({
      key: 'outlook_contacts',
      name: 'Outlook Contacts',
      category: 'microsoft',
      description: 'Two-way sync with Microsoft Outlook Contacts.',
      authType: 'oauth2',
      icon: 'outlook-contacts',
      scopes: ['Contacts.Read', 'Contacts.ReadWrite', 'User.Read'],
      capabilities: [
        {
          type: 'read',
          resource: 'contact',
          description: 'Read Outlook contacts',
        },
        {
          type: 'write',
          resource: 'contact',
          description: 'Create and update contacts',
        },
        {
          type: 'sync',
          resource: 'contact',
          description: 'Two-way contact sync',
        },
        {
          type: 'ai_query',
          resource: 'contact',
          description: 'Query contacts via AI',
        },
      ],
      configSchema: [
        {
          key: 'syncDirection',
          label: 'Sync Direction',
          type: 'select',
          required: true,
          options: ['inbound', 'outbound', 'bidirectional'],
        },
        {
          key: 'folderId',
          label: 'Contact Folder ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: specific contact folder',
        },
      ],
    });

    register({
      key: 'outlook_calendar',
      name: 'Outlook Calendar',
      category: 'microsoft',
      description:
        'Sync events, create bookings, and manage calendar availability via Outlook.',
      authType: 'oauth2',
      icon: 'outlook-calendar',
      scopes: ['Calendars.Read', 'Calendars.ReadWrite', 'User.Read'],
      capabilities: [
        {
          type: 'read',
          resource: 'event',
          description: 'Read calendar events',
        },
        {
          type: 'write',
          resource: 'event',
          description: 'Create and update events',
        },
        {
          type: 'sync',
          resource: 'event',
          description: 'Sync calendar events',
        },
        {
          type: 'ai_action',
          resource: 'event',
          description: 'AI scheduling assistant',
        },
      ],
      configSchema: [
        {
          key: 'calendarId',
          label: 'Calendar ID',
          type: 'string',
          required: false,
          placeholder: 'default',
        },
        {
          key: 'syncDirection',
          label: 'Sync Direction',
          type: 'select',
          required: true,
          options: ['inbound', 'outbound', 'bidirectional'],
        },
      ],
    });

    // ── Communication ──
    register({
      key: 'whatsapp_business',
      name: 'WhatsApp Business',
      category: 'communication',
      description:
        'Send and receive WhatsApp messages, manage templates, and automate conversations.',
      authType: 'api_key',
      icon: 'whatsapp',
      capabilities: [
        {
          type: 'write',
          resource: 'message',
          description: 'Send WhatsApp messages',
        },
        {
          type: 'read',
          resource: 'message',
          description: 'Read message history',
        },
        {
          type: 'webhook',
          resource: 'message',
          description: 'Receive incoming messages',
        },
        {
          type: 'ai_action',
          resource: 'message',
          description: 'AI-powered message responses',
        },
        {
          type: 'sync',
          resource: 'template',
          description: 'Sync message templates',
        },
      ],
      configSchema: [
        {
          key: 'phoneNumberId',
          label: 'Phone Number ID',
          type: 'string',
          required: true,
        },
        {
          key: 'businessAccountId',
          label: 'Business Account ID',
          type: 'string',
          required: true,
        },
        {
          key: 'apiToken',
          label: 'API Token',
          type: 'secret',
          required: true,
        },
        {
          key: 'webhookVerifyToken',
          label: 'Webhook Verify Token',
          type: 'secret',
          required: true,
        },
      ],
    });

    // ── Payment ──
    register({
      key: 'stripe',
      name: 'Stripe',
      category: 'payment',
      description:
        'Process payments, manage subscriptions, handle refunds, and sync transaction data.',
      authType: 'api_key',
      icon: 'stripe',
      capabilities: [
        {
          type: 'read',
          resource: 'payment',
          description: 'Read payment records',
        },
        {
          type: 'read',
          resource: 'subscription',
          description: 'Read subscription data',
        },
        {
          type: 'write',
          resource: 'refund',
          description: 'Process refunds',
        },
        {
          type: 'sync',
          resource: 'transaction',
          description: 'Sync transaction history',
        },
        {
          type: 'webhook',
          resource: 'payment_intent',
          description: 'Receive payment webhooks',
        },
        {
          type: 'ai_query',
          resource: 'transaction',
          description: 'Query transactions via AI',
        },
      ],
      configSchema: [
        {
          key: 'secretKey',
          label: 'Secret Key',
          type: 'secret',
          required: true,
        },
        {
          key: 'webhookSecret',
          label: 'Webhook Secret',
          type: 'secret',
          required: true,
        },
        {
          key: 'publishableKey',
          label: 'Publishable Key',
          type: 'string',
          required: false,
        },
      ],
    });

    register({
      key: 'wipay',
      name: 'WiPay',
      category: 'payment',
      description:
        ' Caribbean payment gateway integration for local and regional transactions.',
      authType: 'api_key',
      icon: 'wipay',
      capabilities: [
        {
          type: 'write',
          resource: 'payment',
          description: 'Process payments via WiPay',
        },
        {
          type: 'read',
          resource: 'transaction',
          description: 'Read transaction records',
        },
        {
          type: 'sync',
          resource: 'transaction',
          description: 'Sync WiPay transactions',
        },
        {
          type: 'webhook',
          resource: 'payment',
          description: 'Receive payment notifications',
        },
      ],
      configSchema: [
        {
          key: 'apiKey',
          label: 'API Key',
          type: 'secret',
          required: true,
        },
        {
          key: 'accountId',
          label: 'Account ID',
          type: 'string',
          required: true,
        },
        {
          key: 'environment',
          label: 'Environment',
          type: 'select',
          required: true,
          options: ['sandbox', 'production'],
        },
      ],
    });

    // ── Form builders ──
    register({
      key: 'typeform',
      name: 'Typeform',
      category: 'form',
      description:
        'Collect and sync Typeform responses. Map form answers to KeyFlowOS records.',
      authType: 'api_key',
      icon: 'typeform',
      capabilities: [
        {
          type: 'read',
          resource: 'form',
          description: 'Read form definitions',
        },
        {
          type: 'read',
          resource: 'response',
          description: 'Read form responses',
        },
        {
          type: 'sync',
          resource: 'response',
          description: 'Sync responses into KeyFlowOS',
        },
        {
          type: 'webhook',
          resource: 'response',
          description: 'Real-time response webhooks',
        },
      ],
      configSchema: [
        {
          key: 'apiToken',
          label: 'API Token',
          type: 'secret',
          required: true,
        },
        {
          key: 'formId',
          label: 'Form ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: limit to a specific form',
        },
        {
          key: 'workspaceId',
          label: 'Workspace ID',
          type: 'string',
          required: false,
        },
      ],
    });

    register({
      key: 'jotform',
      name: 'Jotform',
      category: 'form',
      description:
        'Collect and sync Jotform submissions. Map form data to CRM contacts and leads.',
      authType: 'api_key',
      icon: 'jotform',
      capabilities: [
        {
          type: 'read',
          resource: 'form',
          description: 'Read form definitions',
        },
        {
          type: 'read',
          resource: 'submission',
          description: 'Read form submissions',
        },
        {
          type: 'sync',
          resource: 'submission',
          description: 'Sync submissions into KeyFlowOS',
        },
        {
          type: 'webhook',
          resource: 'submission',
          description: 'Real-time submission webhooks',
        },
      ],
      configSchema: [
        {
          key: 'apiKey',
          label: 'API Key',
          type: 'secret',
          required: true,
        },
        {
          key: 'formId',
          label: 'Form ID',
          type: 'string',
          required: false,
          placeholder: 'Optional: limit to a specific form',
        },
      ],
    });

    // ── Marketing ──
    register({
      key: 'mailchimp',
      name: 'Mailchimp',
      category: 'marketing',
      description:
        'Sync audiences, manage campaigns, and track email marketing performance.',
      authType: 'api_key',
      icon: 'mailchimp',
      capabilities: [
        {
          type: 'read',
          resource: 'audience',
          description: 'Read audience lists',
        },
        {
          type: 'write',
          resource: 'audience',
          description: 'Manage audience members',
        },
        {
          type: 'read',
          resource: 'campaign',
          description: 'Read campaign data',
        },
        {
          type: 'sync',
          resource: 'audience',
          description: 'Sync audiences with KeyFlowOS contacts',
        },
        {
          type: 'ai_action',
          resource: 'campaign',
          description: 'AI-powered campaign recommendations',
        },
      ],
      configSchema: [
        {
          key: 'apiKey',
          label: 'API Key',
          type: 'secret',
          required: true,
        },
        {
          key: 'serverPrefix',
          label: 'Server Prefix',
          type: 'string',
          required: true,
          placeholder: 'e.g. us1',
        },
        {
          key: 'audienceId',
          label: 'Default Audience ID',
          type: 'string',
          required: false,
        },
      ],
    });

    register({
      key: 'sendgrid',
      name: 'SendGrid',
      category: 'marketing',
      description:
        'Send transactional and marketing emails with delivery tracking.',
      authType: 'api_key',
      icon: 'sendgrid',
      capabilities: [
        {
          type: 'write',
          resource: 'email',
          description: 'Send transactional emails',
        },
        {
          type: 'read',
          resource: 'email',
          description: 'Read email delivery status',
        },
        {
          type: 'sync',
          resource: 'template',
          description: 'Sync email templates',
        },
        {
          type: 'webhook',
          resource: 'event',
          description: 'Receive delivery event webhooks',
        },
        {
          type: 'ai_action',
          resource: 'email',
          description: 'AI-generated email content',
        },
      ],
      configSchema: [
        {
          key: 'apiKey',
          label: 'API Key',
          type: 'secret',
          required: true,
        },
        {
          key: 'fromEmail',
          label: 'From Email',
          type: 'string',
          required: false,
          placeholder: 'noreply@yourdomain.com',
        },
        {
          key: 'fromName',
          label: 'From Name',
          type: 'string',
          required: false,
          placeholder: 'Your Business Name',
        },
      ],
    });

    // ── Social / Collaboration ──
    register({
      key: 'slack',
      name: 'Slack',
      category: 'communication',
      description:
        'Send notifications, receive commands, and sync channel activity with KeyFlowOS.',
      authType: 'oauth2',
      icon: 'slack',
      scopes: [
        'chat:write',
        'channels:read',
        'users:read',
        'incoming-webhook',
      ],
      capabilities: [
        {
          type: 'write',
          resource: 'message',
          description: 'Send messages to channels',
        },
        {
          type: 'read',
          resource: 'channel',
          description: 'Read channel information',
        },
        {
          type: 'webhook',
          resource: 'event',
          description: 'Receive Slack events and commands',
        },
        {
          type: 'ai_action',
          resource: 'message',
          description: 'AI-generated Slack notifications',
        },
      ],
      configSchema: [
        {
          key: 'defaultChannel',
          label: 'Default Channel',
          type: 'string',
          required: false,
          placeholder: '#general',
        },
        {
          key: 'botName',
          label: 'Bot Name',
          type: 'string',
          required: false,
          placeholder: 'KeyFlowOS Bot',
        },
      ],
    });

    // ── Automation ──
    register({
      key: 'zapier',
      name: 'Zapier',
      category: 'automation',
      description:
        'Trigger and receive Zapier zaps. Connect KeyFlowOS to 5000+ apps.',
      authType: 'webhook',
      icon: 'zapier',
      capabilities: [
        {
          type: 'webhook',
          resource: 'trigger',
          description: 'Receive Zapier trigger webhooks',
        },
        {
          type: 'write',
          resource: 'action',
          description: 'Send data to Zapier actions',
        },
        {
          type: 'sync',
          resource: 'zap',
          description: 'Sync zap configurations',
        },
        {
          type: 'ai_action',
          resource: 'trigger',
          description: 'AI-powered zap recommendations',
        },
      ],
      configSchema: [
        {
          key: 'webhookUrl',
          label: 'Webhook URL',
          type: 'string',
          required: true,
          placeholder: 'https://hooks.zapier.com/hooks/catch/...',
        },
        {
          key: 'zapId',
          label: 'Zap ID',
          type: 'string',
          required: false,
        },
      ],
    });
}
