import type { ModuleCapability } from '../key-cortex-connector.types';
import { CONTACT_STATUSES } from '../../crm/crm.constants';

const CONTACT_STATUS_ENUM: string[] = [...CONTACT_STATUSES];

export const REVENUE_AND_CRM_CAPABILITIES: ModuleCapability[] = [
    // ── 1. CRM ──────────────────────────────────────────────────────────────
    {
      module: 'crm',
      description: 'Contact relationship management — contacts, leads, tasks, notes, tags, timeline.',
      actions: [
        {
          name: 'create_contact',
          description: 'Create a new contact (a lead, prospect or client).',
          parameters: [
            { name: 'firstName', type: 'string', description: 'First name', required: true },
            { name: 'lastName', type: 'string', description: 'Last name', required: false },
            { name: 'email', type: 'string', description: 'Email address', required: false },
            { name: 'phone', type: 'string', description: 'Phone number', required: false },
            { name: 'company', type: 'string', description: 'Company name', required: false },
            { name: 'tags', type: 'array', description: 'Tags to attach', required: false },
            { name: 'status', type: 'enum', description: 'Contact status', enumValues: CONTACT_STATUS_ENUM, required: false, default: 'LEAD' },
          ],
          requiresApproval: false,
          examples: ['Add a new lead named John Smith', 'Create contact for john@acme.com', 'Add client Jane Doe from Acme Inc'],
        },
        {
          name: 'get_contact',
          description: 'Retrieve full details of a single contact by ID.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
          ],
          requiresApproval: false,
          examples: ['Show me contact #abc123', 'Get details for contact abc-123', 'What do we know about John Smith?'],
        },
        {
          name: 'update_contact',
          description: 'Update fields on an existing contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'firstName', type: 'string', description: 'New first name', required: false },
            { name: 'lastName', type: 'string', description: 'New last name', required: false },
            { name: 'email', type: 'string', description: 'New email', required: false },
            { name: 'phone', type: 'string', description: 'New phone', required: false },
            { name: 'status', type: 'enum', description: 'Updated status', enumValues: CONTACT_STATUS_ENUM, required: false },
            { name: 'tags', type: 'array', description: 'Replace tags', required: false },
          ],
          requiresApproval: false,
          examples: ['Update contact abc123 phone to 555-0199', 'Change John Smith status to client'],
        },
        {
          name: 'delete_contact',
          description: 'Permanently delete a contact and associated data.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
          ],
          requiresApproval: true,
          examples: ['Delete contact abc123', 'Remove John Smith from CRM'],
        },
        {
          name: 'list_contacts',
          description: 'List contacts with optional filtering.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Filter by status', enumValues: CONTACT_STATUS_ENUM, required: false },
            { name: 'tag', type: 'string', description: 'Filter by tag', required: false },
            { name: 'search', type: 'string', description: 'Full-text search query', required: false },
            { name: 'limit', type: 'number', description: 'Page size', required: false, default: 50 },
            { name: 'offset', type: 'number', description: 'Page offset', required: false, default: 0 },
          ],
          requiresApproval: false,
          examples: ['List all clients', 'Show me leads tagged VIP', 'Search contacts named John'],
        },
        {
          name: 'add_task',
          description: 'Add a task to a contact record.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'title', type: 'string', description: 'Task description', required: true },
            { name: 'priority', type: 'enum', description: 'Priority level', enumValues: ['low', 'medium', 'high', 'urgent'], required: false, default: 'medium' },
            { name: 'dueDate', type: 'date', description: 'ISO due date', required: false },
            { name: 'assignedTo', type: 'id', description: 'User ID to assign', required: false },
          ],
          requiresApproval: false,
          examples: ['Add task "Follow up" to contact abc123', 'Remind me to call John tomorrow'],
        },
        {
          name: 'complete_task',
          description: 'Mark a task as completed.',
          parameters: [
            { name: 'taskId', type: 'id', description: 'UUID of the task', required: true },
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'notes', type: 'string', description: 'Completion notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Mark task xyz as done', 'Complete the follow-up task for John'],
        },
        {
          name: 'add_note',
          description: 'Append a note to a contact timeline.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'body', type: 'string', description: 'Note text', required: true },
            { name: 'type', type: 'enum', description: 'Note category', enumValues: ['general', 'call', 'meeting', 'email', 'sms'], required: false, default: 'general' },
          ],
          requiresApproval: false,
          examples: ['Add note to contact abc123: Had a great call', 'Log that John is interested'],
        },
        {
          name: 'add_tag',
          description: 'Attach one or more tags to a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'tags', type: 'array', description: 'Tag strings', required: true },
          ],
          requiresApproval: false,
          examples: ['Tag contact abc123 as VIP', 'Add hot-lead tag to John'],
        },
        {
          name: 'update_status',
          description: 'Change the pipeline status of a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'status', type: 'enum', description: 'New status', enumValues: CONTACT_STATUS_ENUM, required: true },
            { name: 'reason', type: 'string', description: 'Reason for change', required: false },
          ],
          requiresApproval: false,
          examples: ['Move John to client', 'Change status of abc123 to prospect'],
        },
        {
          name: 'log_event',
          description: 'Log a custom event against a contact timeline.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'eventType', type: 'string', description: 'Machine event key', required: true },
            { name: 'metadata', type: 'object', description: 'Arbitrary event payload', required: false },
          ],
          requiresApproval: false,
          examples: ['Log page_view event for contact abc123', 'Record purchase event for John'],
        },
        {
          name: 'merge_contacts',
          description: 'Merge two duplicate contacts into one master record.',
          parameters: [
            { name: 'masterContactId', type: 'id', description: 'UUID to keep', required: true },
            { name: 'duplicateContactId', type: 'id', description: 'UUID to merge in', required: true },
          ],
          requiresApproval: true,
          examples: ['Merge contact abc into def', 'Combine duplicate John Smith records'],
        },
      ],
      queries: [
        {
          name: 'get_contact_timeline',
          description: 'Retrieve chronological activity timeline for a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact', required: true },
            { name: 'limit', type: 'number', description: 'Events to fetch', required: false, default: 50 },
          ],
          returns: 'TimelineEvent[]',
          examples: ['Show timeline for contact abc123', 'What happened with John last week?'],
        },
        {
          name: 'count_contacts',
          description: 'Count contacts matching a filter.',
          parameters: [
            { name: 'status', type: 'enum', description: 'Filter by status', enumValues: CONTACT_STATUS_ENUM, required: false },
            { name: 'tag', type: 'string', description: 'Filter by tag', required: false },
          ],
          returns: 'number',
          examples: ['How many clients do we have?', 'Count leads tagged VIP'],
        },
        {
          name: 'get_tasks',
          description: 'List open tasks for a contact or across the business.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the contact (omit for all)', required: false },
            { name: 'assignedTo', type: 'id', description: 'Filter by assignee', required: false },
            { name: 'priority', type: 'enum', description: 'Filter by priority', enumValues: ['low', 'medium', 'high', 'urgent'], required: false },
            { name: 'status', type: 'enum', description: 'Task status', enumValues: ['open', 'completed', 'overdue'], required: false, default: 'open' },
          ],
          returns: 'Task[]',
          examples: ['What tasks are due today?', 'List open tasks for John'],
        },
        {
          name: 'get_recent_contacts',
          description: 'Fetch contacts created or updated recently.',
          parameters: [
            { name: 'since', type: 'date', description: 'ISO date cutoff', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'Contact[]',
          examples: ['Show recently added contacts', 'Who signed up this week?'],
        },
        {
          name: 'search_contacts',
          description: 'Full-text search across contact fields.',
          parameters: [
            { name: 'query', type: 'string', description: 'Search string', required: true },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'Contact[]',
          examples: ['Find contacts named Acme', 'Search for anyone with gmail'],
        },
      ],
    },

    // ── 2. COMMERCE ─────────────────────────────────────────────────────────
    {
      module: 'commerce',
      description: 'Invoicing, products, orders, quotes, payments, and revenue tracking.',
      actions: [
        {
          name: 'create_invoice',
          description: 'Generate a new invoice for a contact.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the billed contact', required: true },
            { name: 'items', type: 'array', description: 'Line items', required: true },
            { name: 'dueDate', type: 'date', description: 'Payment due date', required: false },
            { name: 'notes', type: 'string', description: 'Invoice notes', required: false },
            { name: 'sendImmediately', type: 'boolean', description: 'Auto-send after creation', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['Invoice John $500 for consulting', 'Create invoice with 3 line items for Acme Corp'],
        },
        {
          name: 'send_invoice',
          description: 'Deliver an existing invoice via email.',
          parameters: [
            { name: 'invoiceId', type: 'id', description: 'UUID of the invoice', required: true },
            { name: 'message', type: 'string', description: 'Custom email body', required: false },
          ],
          requiresApproval: false,
          examples: ['Send invoice INV-001 to John', 'Email the latest invoice'],
        },
        {
          name: 'get_invoice',
          description: 'Retrieve a single invoice by ID.',
          parameters: [
            { name: 'invoiceId', type: 'id', description: 'UUID of the invoice', required: true },
          ],
          requiresApproval: false,
          examples: ['Show invoice INV-001', 'Get invoice details for abc123'],
        },
        {
          name: 'list_invoices',
          description: 'List invoices with optional filters.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'Filter by contact', required: false },
            { name: 'status', type: 'enum', description: 'Invoice status', enumValues: ['draft', 'sent', 'paid', 'overdue', 'cancelled'], required: false },
            { name: 'limit', type: 'number', description: 'Page size', required: false, default: 50 },
          ],
          requiresApproval: false,
          examples: ['List overdue invoices', 'Show all invoices for John', 'Get last 10 invoices'],
        },
        {
          name: 'create_product',
          description: 'Add a new product or service to the catalog.',
          parameters: [
            { name: 'name', type: 'string', description: 'Product name', required: true },
            { name: 'description', type: 'string', description: 'Product description', required: false },
            { name: 'price', type: 'number', description: 'Unit price', required: true },
            { name: 'sku', type: 'string', description: 'Stock-keeping unit', required: false },
            { name: 'taxable', type: 'boolean', description: 'Subject to tax', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Add product "Premium Plan" at $99/mo', 'Create service "Consulting Hour"'],
        },
        {
          name: 'get_product',
          description: 'Fetch a product by ID or SKU.',
          parameters: [
            { name: 'productId', type: 'id', description: 'UUID of the product', required: false },
            { name: 'sku', type: 'string', description: 'SKU code', required: false },
          ],
          requiresApproval: false,
          examples: ['Get product abc123', 'Look up SKU PREMIUM-001'],
        },
        {
          name: 'create_order',
          description: 'Create a new sales order.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the buyer', required: true },
            { name: 'items', type: 'array', description: 'Line items with productId + qty', required: true },
            { name: 'notes', type: 'string', description: 'Order notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Create order for John with 2x Premium Plan'],
        },
        {
          name: 'process_payment',
          description: 'Record or process a payment against an invoice.',
          parameters: [
            { name: 'invoiceId', type: 'id', description: 'UUID of the invoice', required: true },
            { name: 'amount', type: 'number', description: 'Payment amount', required: true },
            { name: 'method', type: 'enum', description: 'Payment method', enumValues: ['card', 'bank_transfer', 'cash', 'check', 'other'], required: true },
            { name: 'reference', type: 'string', description: 'Transaction reference', required: false },
          ],
          requiresApproval: true,
          examples: ['Record $500 payment on invoice INV-001', 'Process payment for invoice abc'],
        },
        {
          name: 'create_quote',
          description: 'Generate a price quote for a prospect.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the prospect', required: true },
            { name: 'items', type: 'array', description: 'Line items', required: true },
            { name: 'validUntil', type: 'date', description: 'Quote expiry date', required: false },
            { name: 'notes', type: 'string', description: 'Quote notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Create a quote for John: 10 hrs at $150/hr'],
        },
        {
          name: 'send_quote',
          description: 'Email a quote to the prospect.',
          parameters: [
            { name: 'quoteId', type: 'id', description: 'UUID of the quote', required: true },
            { name: 'message', type: 'string', description: 'Email body', required: false },
          ],
          requiresApproval: false,
          examples: ['Send quote Q-001 to John', 'Email the quote we prepared'],
        },
      ],
      queries: [
        {
          name: 'get_revenue_summary',
          description: 'Aggregate revenue for a date range.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date (inclusive)', required: true },
            { name: 'to', type: 'date', description: 'End date (inclusive)', required: true },
          ],
          returns: 'RevenueSummary',
          examples: ['What was our revenue this month?', 'Show revenue for Q1'],
        },
        {
          name: 'get_outstanding_invoices',
          description: 'Fetch unpaid or overdue invoices.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'Filter by contact', required: false },
            { name: 'overdueOnly', type: 'boolean', description: 'Only overdue', required: false, default: false },
          ],
          returns: 'Invoice[]',
          examples: ['What invoices are overdue?', 'Show unpaid invoices for John'],
        },
        {
          name: 'get_product_catalog',
          description: 'List all active products and services.',
          parameters: [
            { name: 'search', type: 'string', description: 'Name filter', required: false },
          ],
          returns: 'Product[]',
          examples: ['List all products', 'What services do we offer?'],
        },
        {
          name: 'get_payment_history',
          description: 'Retrieve recorded payments for a contact or invoice.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'Filter by contact', required: false },
            { name: 'invoiceId', type: 'id', description: 'Filter by invoice', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Payment[]',
          examples: ['Show payment history for John', 'List payments on invoice INV-001'],
        },
        {
          name: 'get_quote_status',
          description: 'Check the status of a quote.',
          parameters: [
            { name: 'quoteId', type: 'id', description: 'UUID of the quote', required: true },
          ],
          returns: 'Quote',
          examples: ['Has quote Q-001 been viewed?', 'Status of our proposal'],
        },
      ],
    },

    // ── 3. BOOKINGS ─────────────────────────────────────────────────────────
    {
      module: 'bookings',
      description: 'Appointment scheduling, availability management, and service catalog.',
      actions: [
        {
          name: 'create_booking',
          description: 'Schedule a new appointment.',
          parameters: [
            { name: 'contactId', type: 'id', description: 'UUID of the client', required: true },
            { name: 'serviceId', type: 'id', description: 'UUID of the service', required: true },
            { name: 'startTime', type: 'date', description: 'ISO start datetime', required: true },
            { name: 'endTime', type: 'date', description: 'ISO end datetime', required: false },
            { name: 'staffId', type: 'id', description: 'Assigned staff member', required: false },
            { name: 'notes', type: 'string', description: 'Booking notes', required: false },
          ],
          requiresApproval: false,
          examples: ['Book John for a haircut tomorrow at 2pm', 'Schedule consultation with Jane on Friday'],
        },
        {
          name: 'cancel_booking',
          description: 'Cancel an existing appointment.',
          parameters: [
            { name: 'bookingId', type: 'id', description: 'UUID of the booking', required: true },
            { name: 'reason', type: 'string', description: 'Cancellation reason', required: false },
            { name: 'notifyClient', type: 'boolean', description: 'Send cancellation notice', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Cancel booking abc123', 'Cancel my 3pm appointment'],
        },
        {
          name: 'reschedule_booking',
          description: 'Move an appointment to a new time slot.',
          parameters: [
            { name: 'bookingId', type: 'id', description: 'UUID of the booking', required: true },
            { name: 'newStartTime', type: 'date', description: 'New ISO start datetime', required: true },
            { name: 'newEndTime', type: 'date', description: 'New ISO end datetime', required: false },
            { name: 'notifyClient', type: 'boolean', description: 'Notify client of change', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Reschedule booking abc to Thursday 10am', 'Move my appointment to next week'],
        },
        {
          name: 'confirm_booking',
          description: 'Confirm a pending booking.',
          parameters: [
            { name: 'bookingId', type: 'id', description: 'UUID of the booking', required: true },
            { name: 'sendConfirmation', type: 'boolean', description: 'Email confirmation', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Confirm booking abc123', 'Approve the pending appointment'],
        },
        {
          name: 'add_service',
          description: 'Add a new bookable service.',
          parameters: [
            { name: 'name', type: 'string', description: 'Service name', required: true },
            { name: 'duration', type: 'number', description: 'Duration in minutes', required: true },
            { name: 'price', type: 'number', description: 'Service price', required: false },
            { name: 'description', type: 'string', description: 'Service description', required: false },
            { name: 'buffer', type: 'number', description: 'Buffer time in minutes', required: false, default: 0 },
          ],
          requiresApproval: false,
          examples: ['Add service "Deep Tissue Massage" 60 min', 'Create 30-min consultation service'],
        },
        {
          name: 'update_service',
          description: 'Modify an existing service.',
          parameters: [
            { name: 'serviceId', type: 'id', description: 'UUID of the service', required: true },
            { name: 'name', type: 'string', description: 'New name', required: false },
            { name: 'duration', type: 'number', description: 'New duration (min)', required: false },
            { name: 'price', type: 'number', description: 'New price', required: false },
            { name: 'active', type: 'boolean', description: 'Enable/disable', required: false },
          ],
          requiresApproval: false,
          examples: ['Update service abc123 price to $75', 'Change massage duration to 90 min'],
        },
        {
          name: 'set_availability',
          description: 'Define when a staff member or resource is available.',
          parameters: [
            { name: 'staffId', type: 'id', description: 'UUID of staff member', required: true },
            { name: 'dayOfWeek', type: 'enum', description: 'Day', enumValues: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], required: true },
            { name: 'startTime', type: 'string', description: 'HH:MM open time', required: true },
            { name: 'endTime', type: 'string', description: 'HH:MM close time', required: true },
          ],
          requiresApproval: false,
          examples: ['Set Dr. Smith availability Mon-Fri 9-5'],
        },
        {
          name: 'block_time',
          description: 'Block out time (break, time-off, buffer).',
          parameters: [
            { name: 'staffId', type: 'id', description: 'UUID of staff member', required: true },
            { name: 'startTime', type: 'date', description: 'ISO start', required: true },
            { name: 'endTime', type: 'date', description: 'ISO end', required: true },
            { name: 'reason', type: 'string', description: 'Block reason', required: false },
          ],
          requiresApproval: false,
          examples: ['Block lunch break 12-1pm for Dr. Smith'],
        },
      ],
      queries: [
        {
          name: 'get_availability',
          description: 'Find open appointment slots for a service and date range.',
          parameters: [
            { name: 'serviceId', type: 'id', description: 'UUID of the service', required: true },
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'staffId', type: 'id', description: 'Preferred staff (optional)', required: false },
          ],
          returns: 'AvailabilitySlot[]',
          examples: ['When is Dr. Smith free next week?', 'Show availability for haircuts on Friday'],
        },
        {
          name: 'get_upcoming_bookings',
          description: 'List confirmed bookings in a date range.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
            { name: 'contactId', type: 'id', description: 'Filter by client', required: false },
            { name: 'staffId', type: 'id', description: 'Filter by staff', required: false },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 50 },
          ],
          returns: 'Booking[]',
          examples: ['What appointments do we have today?', 'Show bookings for John'],
        },
        {
          name: 'get_services',
          description: 'List all bookable services.',
          parameters: [
            { name: 'activeOnly', type: 'boolean', description: 'Only active services', required: false, default: true },
          ],
          returns: 'Service[]',
          examples: ['What services do we offer?', 'List all active services'],
        },
        {
          name: 'get_staff_schedule',
          description: 'Retrieve schedule for a staff member.',
          parameters: [
            { name: 'staffId', type: 'id', description: 'UUID of staff', required: true },
            { name: 'date', type: 'date', description: 'Date to retrieve', required: true },
          ],
          returns: 'ScheduleEntry[]',
          examples: ['What does Dr. Smith schedule look like today?'],
        },
      ],
    },
];
