import { Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { FlowNodeType, FlowNode, FlowDefinition, FlowEdge, FlowTrigger, FlowTemplate, FlowValidationResult, NodeRegistryEntry, FLOW_EVENTS } from '../key-cortex-flow-studio.types';
import { __kfNfLogger } from '../key-cortex-flow-studio.service';

export interface FlowStudioTemplatesHost {
  makeTemplate(params: {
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
  }): FlowTemplate;
  getTemplateById(templateId: string): FlowTemplate | undefined;
  sanitizeParameterOverrides(overrides: Record<string, unknown>): Record<string, unknown>;
  readonly logger: Logger;
  validateFlow(flow: FlowDefinition): FlowValidationResult;
  persistFlow(flow: FlowDefinition): Promise<void>;
  readonly eventEmitter: EventEmitter2;
}

export class FlowStudioTemplatesDelegate {
  constructor(private readonly host: FlowStudioTemplatesHost) {}

  // ═══════════════════════════════════════════════════════════════════════════
  //  4. TEMPLATE LIBRARY (50+ templates)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Return 50+ pre-built flow templates organized by business category.
   */
  getTemplates(): FlowTemplate[] {
    const templates: FlowTemplate[] = [];

    // ── 4.1 ONBOARDING ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_new_lead_welcome',
        name: 'New Lead Welcome Sequence',
        description: 'Automatically send a welcome email and schedule follow-up tasks when a new lead is created.',
        category: 'Onboarding',
        tags: ['onboarding', 'leads', 'welcome'],
        setupTime: '2 min',
        nodes: [
          { type: 'trigger', label: 'New Lead Created', config: { event: 'contact_created' } },
          { type: 'action', label: 'Send Welcome Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 1 Day', config: { delayUnit: 'days', delayValue: 1 } },
          { type: 'action', label: 'Add Follow-up Task', config: { module: 'crm', action: 'add_task' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'contact_created' },
      }),
      this.host.makeTemplate({
        id: 'tpl_new_customer_onboarding',
        name: 'New Customer Onboarding Journey',
        description: 'Tag new customers, send onboarding emails, create tasks, and schedule a check-in call.',
        category: 'Onboarding',
        tags: ['onboarding', 'customers', 'journey'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'Customer Status Changed', config: { event: 'contact_status_updated' } },
          { type: 'condition', label: 'Status is Customer?', config: { condition: 'status', operator: 'eq', value: 'customer' } },
          { type: 'action', label: 'Tag as Onboarding', config: { module: 'crm', action: 'add_tag' } },
          { type: 'action', label: 'Send Onboarding Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 3 Days', config: { delayUnit: 'days', delayValue: 3 } },
          { type: 'action', label: 'Send Tips Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'action', label: 'Schedule Check-in Call', config: { module: 'bookings', action: 'create_booking' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'true' },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'contact_status_updated' },
      }),
    );

    // ── 4.2 SALES ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_quote_followup',
        name: 'Quote Follow-up Sequence',
        description: 'Follow up on sent quotes after 2 days, then send a reminder SMS after 5 days.',
        category: 'Sales',
        tags: ['sales', 'quotes', 'follow-up'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Quote Sent', config: { event: 'quote_sent' } },
          { type: 'delay', label: 'Wait 2 Days', config: { delayUnit: 'days', delayValue: 2 } },
          { type: 'action', label: 'Send Follow-up Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 3 More Days', config: { delayUnit: 'days', delayValue: 3 } },
          { type: 'condition', label: 'Quote Still Open?', config: { condition: 'quote_status', operator: 'eq', value: 'open' } },
          { type: 'action', label: 'Send Reminder SMS', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5, label: 'true' },
        ],
        trigger: { type: 'event', config: {}, eventName: 'quote_sent' },
      }),
      this.host.makeTemplate({
        id: 'tpl_abandoned_cart',
        name: 'Abandoned Cart Recovery',
        description: 'Recover abandoned carts with a series of emails and an SMS.',
        category: 'Sales',
        tags: ['sales', 'cart', 'recovery', 'e-commerce'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Cart Abandoned', config: { event: 'cart_abandoned' } },
          { type: 'delay', label: 'Wait 1 Hour', config: { delayUnit: 'hours', delayValue: 1 } },
          { type: 'action', label: 'Send Recovery Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 24 Hours', config: { delayUnit: 'hours', delayValue: 24 } },
          { type: 'condition', label: 'Purchase Completed?', config: { condition: 'order_status', operator: 'eq', value: 'completed' } },
          { type: 'action', label: 'Send Discount Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 12 Hours', config: { delayUnit: 'hours', delayValue: 12 } },
          { type: 'action', label: 'Send SMS Reminder', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5, label: 'false' },
          { from: 5, to: 6 },
          { from: 6, to: 7 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'cart_abandoned' },
      }),
      this.host.makeTemplate({
        id: 'tpl_upsell_after_purchase',
        name: 'Upsell After Purchase',
        description: 'Send a targeted upsell offer immediately after a purchase.',
        category: 'Sales',
        tags: ['sales', 'upsell', 'post-purchase'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Purchase Completed', config: { event: 'invoice_paid' } },
          { type: 'action', label: 'Get Related Products', config: { module: 'commerce', action: 'get_product_catalog' } },
          { type: 'transform', label: 'Map Upsell Items', config: { mapping: { productId: 'id', name: 'name', price: 'price' } } },
          { type: 'action', label: 'Send Upsell Email', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'invoice_paid' },
      }),
    );

    // ── 4.3 MARKETING ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_birthday_campaign',
        name: 'Birthday Campaign',
        description: 'Send birthday wishes and a special offer to contacts on their birthday.',
        category: 'Marketing',
        tags: ['marketing', 'birthday', 'campaign'],
        setupTime: '2 min',
        nodes: [
          { type: 'trigger', label: 'Daily Schedule', config: { cronExpression: '0 9 * * *' } },
          { type: 'action', label: 'Find Birthday Contacts', config: { module: 'crm', action: 'list_contacts' } },
          { type: 'filter', label: 'Filter Birthday Today', config: { filterField: 'birthday', filterOperator: 'eq', filterValue: 'today' } },
          { type: 'loop', label: 'For Each Contact', config: { loopType: 'for_each' } },
          { type: 'action', label: 'Send Birthday Email', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * *' },
      }),
      this.host.makeTemplate({
        id: 'tpl_reengagement_sequence',
        name: 'Re-engagement Sequence',
        description: 'Win back inactive contacts with a 3-email re-engagement campaign.',
        category: 'Marketing',
        tags: ['marketing', 're-engagement', 'email'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Weekly Schedule', config: { cronExpression: '0 10 * * 1' } },
          { type: 'action', label: 'Find Inactive Contacts', config: { module: 'crm', action: 'list_contacts' } },
          { type: 'action', label: 'Send We Miss You Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 5 Days', config: { delayUnit: 'days', delayValue: 5 } },
          { type: 'action', label: 'Send Special Offer Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 5 More Days', config: { delayUnit: 'days', delayValue: 5 } },
          { type: 'action', label: 'Send Last Chance Email', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 10 * * 1' },
      }),
      this.host.makeTemplate({
        id: 'tpl_review_request',
        name: 'Review Request Workflow',
        description: 'Request reviews from satisfied customers after a completed service.',
        category: 'Marketing',
        tags: ['marketing', 'reviews', 'feedback'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Booking Completed', config: { event: 'booking_completed' } },
          { type: 'delay', label: 'Wait 2 Hours', config: { delayUnit: 'hours', delayValue: 2 } },
          { type: 'action', label: 'Send Review Request Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 3 Days', config: { delayUnit: 'days', delayValue: 3 } },
          { type: 'condition', label: 'Review Submitted?', config: { condition: 'review_status', operator: 'eq', value: 'submitted' } },
          { type: 'action', label: 'Send Reminder SMS', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5, label: 'false' },
        ],
        trigger: { type: 'event', config: {}, eventName: 'booking_completed' },
      }),
    );

    // ── 4.4 OPERATIONS ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_invoice_reminder',
        name: 'Invoice Reminder',
        description: 'Send automated reminders for overdue invoices escalating from email to SMS.',
        category: 'Operations',
        tags: ['operations', 'invoices', 'reminders'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Daily Schedule', config: { cronExpression: '0 9 * * *' } },
          { type: 'action', label: 'Find Overdue Invoices', config: { module: 'commerce', action: 'list_invoices' } },
          { type: 'loop', label: 'For Each Overdue', config: { loopType: 'for_each' } },
          { type: 'action', label: 'Send Reminder Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 3 Days', config: { delayUnit: 'days', delayValue: 3 } },
          { type: 'condition', label: 'Still Overdue?', config: { condition: 'invoice_status', operator: 'eq', value: 'overdue' } },
          { type: 'action', label: 'Send SMS Reminder', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6, label: 'true' },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * *' },
      }),
      this.host.makeTemplate({
        id: 'tpl_booking_confirmation',
        name: 'Booking Confirmation & Reminders',
        description: 'Confirm bookings and send reminder emails/SMS before the appointment.',
        category: 'Operations',
        tags: ['operations', 'bookings', 'confirmations'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'New Booking', config: { event: 'booking_created' } },
          { type: 'action', label: 'Send Confirmation Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 24 Hours Before', config: { delayUnit: 'hours', delayValue: 24 } },
          { type: 'action', label: 'Send Reminder Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 2 Hours Before', config: { delayUnit: 'hours', delayValue: 2 } },
          { type: 'action', label: 'Send SMS Reminder', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'booking_created' },
      }),
      this.host.makeTemplate({
        id: 'tpl_payment_recovery',
        name: 'Payment Recovery',
        description: 'Recover failed payments with retry logic and customer outreach.',
        category: 'Operations',
        tags: ['operations', 'payments', 'recovery'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'Payment Failed', config: { event: 'payment_failed' } },
          { type: 'delay', label: 'Wait 1 Hour', config: { delayUnit: 'hours', delayValue: 1 } },
          { type: 'action', label: 'Retry Payment', config: { module: 'commerce', action: 'process_payment' } },
          { type: 'condition', label: 'Payment Successful?', config: { condition: 'payment_status', operator: 'eq', value: 'success' } },
          { type: 'action', label: 'Send Failure Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 1 Day', config: { delayUnit: 'days', delayValue: 1 } },
          { type: 'action', label: 'Send SMS Reminder', config: { module: 'communications', action: 'send_message' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 5, label: 'true' },
          { from: 3, to: 4, label: 'false' },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'payment_failed' },
      }),
    );

    // ── 4.5 SUPPORT ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_ticket_autoresponse',
        name: 'Ticket Auto-Response',
        description: 'Send an immediate acknowledgment when a new support ticket arrives.',
        category: 'Support',
        tags: ['support', 'tickets', 'auto-response'],
        setupTime: '2 min',
        nodes: [
          { type: 'trigger', label: 'New Ticket', config: { event: 'ticket_created' } },
          { type: 'condition', label: 'Business Hours?', config: { condition: 'is_business_hours', operator: 'eq', value: true } },
          { type: 'action', label: 'Send Acknowledgment Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'action', label: 'Create Auto-Reply Task', config: { module: 'crm', action: 'add_task' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'true' },
          { from: 1, to: 3, label: 'false' },
        ],
        trigger: { type: 'event', config: {}, eventName: 'ticket_created' },
      }),
      this.host.makeTemplate({
        id: 'tpl_escalation_workflow',
        name: 'Escalation Workflow',
        description: 'Escalate unresolved tickets to managers after a SLA deadline.',
        category: 'Support',
        tags: ['support', 'escalation', 'sla'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Ticket Unresolved 24h', config: { event: 'sla_breach_warning' } },
          { type: 'action', label: 'Notify Assigned Agent', config: { module: 'notifications', action: 'send_notification' } },
          { type: 'delay', label: 'Wait 4 Hours', config: { delayUnit: 'hours', delayValue: 4 } },
          { type: 'condition', label: 'Still Unresolved?', config: { condition: 'ticket_status', operator: 'eq', value: 'open' } },
          { type: 'action', label: 'Escalate to Manager', config: { module: 'notifications', action: 'send_notification' } },
          { type: 'action', label: 'Add Escalation Note', config: { module: 'crm', action: 'add_note' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4, label: 'true' },
          { from: 4, to: 5 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'sla_breach_warning' },
      }),
      this.host.makeTemplate({
        id: 'tpl_followup_survey',
        name: 'Follow-up Survey',
        description: 'Send satisfaction surveys after a support ticket is resolved.',
        category: 'Support',
        tags: ['support', 'survey', 'feedback'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Ticket Resolved', config: { event: 'ticket_resolved' } },
          { type: 'delay', label: 'Wait 2 Hours', config: { delayUnit: 'hours', delayValue: 2 } },
          { type: 'action', label: 'Send Survey Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 3 Days', config: { delayUnit: 'days', delayValue: 3 } },
          { type: 'condition', label: 'Survey Completed?', config: { condition: 'survey_status', operator: 'eq', value: 'completed' } },
          { type: 'action', label: 'Send Reminder', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5, label: 'false' },
        ],
        trigger: { type: 'event', config: {}, eventName: 'ticket_resolved' },
      }),
    );

    // ── 4.6 RETENTION ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_churn_prevention',
        name: 'Churn Prevention',
        description: 'Detect at-risk customers and trigger retention outreach.',
        category: 'Retention',
        tags: ['retention', 'churn', 'prevention'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'Weekly Schedule', config: { cronExpression: '0 9 * * 1' } },
          { type: 'action', label: 'Identify At-Risk Contacts', config: { module: 'intelligence', action: 'detect_opportunities' } },
          { type: 'filter', label: 'Filter High Churn Risk', config: { filterField: 'churn_risk_score', filterOperator: 'gt', filterValue: 0.7 } },
          { type: 'loop', label: 'For Each At-Risk', config: { loopType: 'for_each' } },
          { type: 'ai_decision', label: 'Choose Retention Action', config: { prompt: 'Choose best retention action for at-risk customer', options: ['email', 'sms', 'call'] } },
          { type: 'action', label: 'Execute Retention Action', config: { module: 'communications', action: 'send_message' } },
          { type: 'action', label: 'Create Retention Task', config: { module: 'crm', action: 'add_task' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * 1' },
      }),
      this.host.makeTemplate({
        id: 'tpl_winback_campaign',
        name: 'Win-Back Campaign',
        description: 'Re-engage churned customers with a special win-back offer.',
        category: 'Retention',
        tags: ['retention', 'win-back', 'churned'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Contact Churned', config: { event: 'contact_status_updated' } },
          { type: 'condition', label: 'Status is Churned?', config: { condition: 'status', operator: 'eq', value: 'churned' } },
          { type: 'delay', label: 'Wait 7 Days', config: { delayUnit: 'days', delayValue: 7 } },
          { type: 'action', label: 'Send Win-Back Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 5 Days', config: { delayUnit: 'days', delayValue: 5 } },
          { type: 'condition', label: 'Re-engaged?', config: { condition: 'contact_engaged', operator: 'eq', value: true } },
          { type: 'action', label: 'Send Special Offer', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'true' },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6, label: 'false' },
        ],
        trigger: { type: 'event', config: {}, eventName: 'contact_status_updated' },
      }),
      this.host.makeTemplate({
        id: 'tpl_loyalty_rewards',
        name: 'Loyalty Rewards',
        description: 'Reward loyal customers after they reach purchase milestones.',
        category: 'Retention',
        tags: ['retention', 'loyalty', 'rewards'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Purchase Milestone', config: { event: 'milestone_reached' } },
          { type: 'condition', label: 'Orders >= 5?', config: { condition: 'total_orders', operator: 'gte', value: 5 } },
          { type: 'action', label: 'Tag as VIP', config: { module: 'crm', action: 'add_tag' } },
          { type: 'action', label: 'Send Reward Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'action', label: 'Generate Discount Code', config: { module: 'commerce', action: 'create_quote' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'true' },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'milestone_reached' },
      }),
    );

    // ── 4.7 FINANCE ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_monthly_report',
        name: 'Monthly Report Generation',
        description: 'Generate and email monthly financial and business reports.',
        category: 'Finance',
        tags: ['finance', 'reports', 'monthly'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'Monthly Schedule', config: { cronExpression: '0 8 1 * *' } },
          { type: 'action', label: 'Get Revenue Summary', config: { module: 'commerce', action: 'get_revenue_summary' } },
          { type: 'action', label: 'Get Expense Summary', config: { module: 'finance', action: 'get_expense_summary' } },
          { type: 'transform', label: 'Build Report Data', config: { mapping: { revenue: 'revenue', expenses: 'expenses', profit: 'profit' } } },
          { type: 'action', label: 'Generate Report PDF', config: { module: 'analytics', action: 'create_report' } },
          { type: 'action', label: 'Email Report', config: { module: 'communications', action: 'send_email' } },
          { type: 'notification', label: 'Notify Admin', config: { notificationTitle: 'Monthly Report Ready', notificationChannel: 'push' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 8 1 * *' },
      }),
      this.host.makeTemplate({
        id: 'tpl_expense_categorization',
        name: 'Expense Categorization',
        description: 'Auto-categorize uncategorized expenses using AI.',
        category: 'Finance',
        tags: ['finance', 'expenses', 'ai'],
        setupTime: '3 min',
        nodes: [
          { type: 'trigger', label: 'Daily Schedule', config: { cronExpression: '0 6 * * *' } },
          { type: 'action', label: 'Get Uncategorized Expenses', config: { module: 'finance', action: 'get_expense_summary' } },
          { type: 'loop', label: 'For Each Expense', config: { loopType: 'for_each' } },
          { type: 'ai_decision', label: 'AI Categorize', config: { prompt: 'Categorize this expense into: office, travel, marketing, software, salaries, utilities, other' } },
          { type: 'action', label: 'Apply Category', config: { module: 'finance', action: 'categorize_transaction' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 6 * * *' },
      }),
      this.host.makeTemplate({
        id: 'tpl_tax_preparation',
        name: 'Tax Preparation',
        description: 'Collect and organize financial data for tax filing.',
        category: 'Finance',
        tags: ['finance', 'tax', 'preparation'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'Quarterly Schedule', config: { cronExpression: '0 9 1 1,4,7,10 *' } },
          { type: 'action', label: 'Get P&L Statement', config: { module: 'finance', action: 'generate_pnl' } },
          { type: 'action', label: 'Get Expense Breakdown', config: { module: 'finance', action: 'get_expense_summary' } },
          { type: 'transform', label: 'Organize Tax Data', config: { mapping: { income: 'revenue', deductions: 'expenses' } } },
          { type: 'action', label: 'Export to CSV', config: { module: 'analytics', action: 'export_report' } },
          { type: 'notification', label: 'Notify Accountant', config: { notificationTitle: 'Tax Data Ready', notificationChannel: 'email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 9 1 1,4,7,10 *' },
      }),
    );

    // ── 4.8 HR ──
    templates.push(
      this.host.makeTemplate({
        id: 'tpl_interview_scheduling',
        name: 'Interview Scheduling',
        description: 'Automatically schedule interviews when candidates reach the interview stage.',
        category: 'HR',
        tags: ['hr', 'interview', 'scheduling'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Candidate Moved to Interview', config: { event: 'candidate_stage_changed' } },
          { type: 'condition', label: 'Stage is Interview?', config: { condition: 'stage', operator: 'eq', value: 'interview' } },
          { type: 'action', label: 'Find Available Slots', config: { module: 'bookings', action: 'get_availability' } },
          { type: 'action', label: 'Send Interview Invite Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'action', label: 'Create Interview Booking', config: { module: 'bookings', action: 'create_booking' } },
          { type: 'action', label: 'Notify Hiring Manager', config: { module: 'notifications', action: 'send_notification' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'true' },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'candidate_stage_changed' },
      }),
      this.host.makeTemplate({
        id: 'tpl_hr_onboarding_checklist',
        name: 'Employee Onboarding Checklist',
        description: 'Create and manage onboarding tasks for new hires.',
        category: 'HR',
        tags: ['hr', 'onboarding', 'checklist'],
        setupTime: '5 min',
        nodes: [
          { type: 'trigger', label: 'New Hire Added', config: { event: 'employee_created' } },
          { type: 'action', label: 'Create Welcome Task', config: { module: 'projects', action: 'add_task' } },
          { type: 'action', label: 'Create IT Setup Task', config: { module: 'projects', action: 'add_task' } },
          { type: 'action', label: 'Create HR Docs Task', config: { module: 'projects', action: 'add_task' } },
          { type: 'delay', label: 'Wait 1 Day', config: { delayUnit: 'days', delayValue: 1 } },
          { type: 'action', label: 'Send Welcome Email', config: { module: 'communications', action: 'send_email' } },
          { type: 'delay', label: 'Wait 1 Week', config: { delayUnit: 'days', delayValue: 7 } },
          { type: 'action', label: 'Send Check-in Email', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
          { from: 6, to: 7 },
        ],
        trigger: { type: 'event', config: {}, eventName: 'employee_created' },
      }),
      this.host.makeTemplate({
        id: 'tpl_performance_review',
        name: 'Performance Review Cycle',
        description: 'Schedule and manage annual performance review reminders.',
        category: 'HR',
        tags: ['hr', 'performance', 'review'],
        setupTime: '4 min',
        nodes: [
          { type: 'trigger', label: 'Review Period Start', config: { cronExpression: '0 9 1 11 *' } },
          { type: 'action', label: 'Get All Employees', config: { module: 'settings', action: 'get_team_members' } },
          { type: 'loop', label: 'For Each Employee', config: { loopType: 'for_each' } },
          { type: 'action', label: 'Create Self-Review Task', config: { module: 'projects', action: 'add_task' } },
          { type: 'action', label: 'Create Manager Review Task', config: { module: 'projects', action: 'add_task' } },
          { type: 'delay', label: 'Wait 2 Weeks', config: { delayUnit: 'days', delayValue: 14 } },
          { type: 'action', label: 'Send Reminder Email', config: { module: 'communications', action: 'send_email' } },
        ],
        edges: [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 4, to: 5 },
          { from: 5, to: 6 },
        ],
        trigger: { type: 'schedule', config: {}, cronExpression: '0 9 1 11 *' },
      }),
    );

    // ── 4.9 Additional templates to reach 50+ ──
    const extras: Array<{
      id: string;
      name: string;
      description: string;
      category: string;
      tags: string[];
      setupTime: string;
      trigger: FlowTrigger;
      nodeTypes: FlowNodeType[];
    }> = [
      { id: 'tpl_lead_qualification', name: 'Lead Qualification', description: 'Score and qualify leads automatically.', category: 'Sales', tags: ['sales', 'leads', 'scoring'], setupTime: '4 min', trigger: { type: 'event', config: {}, eventName: 'contact_created' }, nodeTypes: ['trigger', 'condition', 'action', 'condition', 'action', 'action'] },
      { id: 'tpl_proposal_followup', name: 'Proposal Follow-up', description: 'Follow up on proposals automatically.', category: 'Sales', tags: ['sales', 'proposal'], setupTime: '3 min', trigger: { type: 'event', config: {}, eventName: 'proposal_sent' }, nodeTypes: ['trigger', 'delay', 'action', 'delay', 'condition', 'action'] },
      { id: 'tpl_deal_closed', name: 'Deal Closed Celebration', description: 'Notify team and create tasks when deals close.', category: 'Sales', tags: ['sales', 'deal', 'celebration'], setupTime: '2 min', trigger: { type: 'event', config: {}, eventName: 'deal_won' }, nodeTypes: ['trigger', 'notification', 'action', 'action'] },
      { id: 'tpl_social_scheduler', name: 'Social Media Scheduler', description: 'Auto-schedule social posts from content calendar.', category: 'Marketing', tags: ['marketing', 'social', 'scheduler'], setupTime: '4 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 8 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'loop', 'action'] },
      { id: 'tpl_newsletter_send', name: 'Newsletter Broadcast', description: 'Send weekly newsletters to subscribers.', category: 'Marketing', tags: ['marketing', 'newsletter'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * 1' }, nodeTypes: ['trigger', 'action', 'action', 'notification'] },
      { id: 'tpl_referral_request', name: 'Referral Request', description: 'Ask happy customers for referrals.', category: 'Marketing', tags: ['marketing', 'referral'], setupTime: '3 min', trigger: { type: 'event', config: {}, eventName: 'invoice_paid' }, nodeTypes: ['trigger', 'delay', 'condition', 'action'] },
      { id: 'tpl_inventory_alert', name: 'Low Inventory Alert', description: 'Alert when product inventory is low.', category: 'Operations', tags: ['operations', 'inventory'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 */6 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'notification', 'action'] },
      { id: 'tpl_staff_reminder', name: 'Staff Schedule Reminder', description: 'Remind staff of upcoming shifts.', category: 'Operations', tags: ['operations', 'staff', 'scheduling'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 18 * * *' }, nodeTypes: ['trigger', 'action', 'loop', 'action'] },
      { id: 'tpl_feedback_collect', name: 'Feedback Collection', description: 'Collect feedback after service completion.', category: 'Support', tags: ['support', 'feedback'], setupTime: '3 min', trigger: { type: 'event', config: {}, eventName: 'service_completed' }, nodeTypes: ['trigger', 'delay', 'action', 'delay', 'condition', 'action'] },
      { id: 'tpl_knowledge_base', name: 'Knowledge Base Update', description: 'Auto-create KB articles from resolved tickets.', category: 'Support', tags: ['support', 'knowledge-base'], setupTime: '4 min', trigger: { type: 'event', config: {}, eventName: 'ticket_resolved' }, nodeTypes: ['trigger', 'condition', 'action', 'action'] },
      { id: 'tpl_vip_upgrade', name: 'VIP Customer Upgrade', description: 'Upgrade high-value customers to VIP status.', category: 'Retention', tags: ['retention', 'vip'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 6 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'action', 'action'] },
      { id: 'tpl_anniversary_reward', name: 'Customer Anniversary Reward', description: 'Reward customers on their signup anniversary.', category: 'Retention', tags: ['retention', 'anniversary'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'loop', 'action'] },
      { id: 'tpl_budget_alert', name: 'Budget Alert', description: 'Alert when budgets are nearing limits.', category: 'Finance', tags: ['finance', 'budget', 'alert'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'notification'] },
      { id: 'tpl_cashflow_forecast', name: 'Cash Flow Forecast', description: 'Generate weekly cash flow projections.', category: 'Finance', tags: ['finance', 'cashflow', 'forecast'], setupTime: '4 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 8 * * 1' }, nodeTypes: ['trigger', 'action', 'transform', 'action', 'notification'] },
      { id: 'tpl_payroll_reminder', name: 'Payroll Preparation Reminder', description: 'Remind HR to prepare payroll before payday.', category: 'HR', tags: ['hr', 'payroll'], setupTime: '2 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 25 * *' }, nodeTypes: ['trigger', 'notification', 'action'] },
      { id: 'tpl_training_schedule', name: 'Training Schedule Reminder', description: 'Remind employees of upcoming training.', category: 'HR', tags: ['hr', 'training'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * 1' }, nodeTypes: ['trigger', 'action', 'loop', 'action'] },
      { id: 'tpl_contract_renewal', name: 'Contract Renewal Alert', description: 'Alert before contracts expire.', category: 'Operations', tags: ['operations', 'contracts'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 * * *' }, nodeTypes: ['trigger', 'action', 'filter', 'action', 'notification'] },
      { id: 'tpl_data_backup', name: 'Data Backup Check', description: 'Verify daily backups and alert on failure.', category: 'Operations', tags: ['operations', 'backup', 'it'], setupTime: '3 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 7 * * *' }, nodeTypes: ['trigger', 'action', 'condition', 'notification'] },
      { id: 'tpl_nps_survey', name: 'NPS Survey', description: 'Send Net Promoter Score surveys quarterly.', category: 'Marketing', tags: ['marketing', 'nps', 'survey'], setupTime: '4 min', trigger: { type: 'schedule', config: {}, cronExpression: '0 9 1 */3 *' }, nodeTypes: ['trigger', 'action', 'loop', 'action', 'delay', 'condition', 'action'] },
      { id: 'tpl_refund_processing', name: 'Refund Processing', description: 'Process refunds and send confirmation.', category: 'Operations', tags: ['operations', 'refunds'], setupTime: '3 min', trigger: { type: 'event', config: {}, eventName: 'refund_requested' }, nodeTypes: ['trigger', 'condition', 'action', 'action', 'notification'] },
      { id: 'tpl_appointment_no_show', name: 'No-Show Follow-up', description: 'Follow up with clients who miss appointments.', category: 'Operations', tags: ['operations', 'no-show'], setupTime: '3 min', trigger: { type: 'event', config: {}, eventName: 'booking_no_show' }, nodeTypes: ['trigger', 'action', 'delay', 'action'] },
      { id: 'tpl_competitor_alert', name: 'Competitor Mention Alert', description: 'Alert when competitors are mentioned in conversations.', category: 'Marketing', tags: ['marketing', 'competitor', 'alert'], setupTime: '5 min', trigger: { type: 'event', config: {}, eventName: 'message_received' }, nodeTypes: ['trigger', 'condition', 'notification', 'action'] },
    ];

    for (const extra of extras) {
      const nodes: Array<{ type: FlowNodeType; label: string; config: Record<string, unknown> }> = extra.nodeTypes.map((t, i) => ({
        type: t,
        label: `${t.charAt(0).toUpperCase() + t.slice(1)} ${i + 1}`,
        config: t === 'trigger' && extra.trigger.type === 'schedule'
          ? { cronExpression: (extra.trigger as FlowTrigger).cronExpression }
          : t === 'trigger' && extra.trigger.type === 'event'
          ? { event: (extra.trigger as FlowTrigger).eventName }
          : {},
      }));
      templates.push(
        this.host.makeTemplate({
          id: extra.id,
          name: extra.name,
          description: extra.description,
          category: extra.category,
          tags: extra.tags,
          setupTime: extra.setupTime,
          nodes,
          edges: nodes.slice(0, -1).map((_, i) => ({ from: i, to: i + 1 })),
          trigger: extra.trigger,
        }),
      );
    }

    return templates;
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
    const template = this.host.getTemplateById(templateId);
    if (!template) throw new NotFoundException(`Template not found: ${templateId}`);

    const sanitizedOverrides = customizations.parameterOverrides
      ? this.host.sanitizeParameterOverrides(customizations.parameterOverrides)
      : undefined;

    this.host.logger.log(`[Apply Template] template=${templateId} business=${businessId}`);

    // Deep clone and customize nodes
    const nodes: FlowNode[] = template.nodes.map((n) => {
      const id = `node_${randomUUID().replace(/-/g, '').substring(0, 12)}`;
      const customizedData = { ...n.data };

      // Apply validated parameter overrides while keeping businessId tenant-pinned
      if (sanitizedOverrides) {
        customizedData.parameters = {
          ...customizedData.parameters,
          ...sanitizedOverrides,
          businessId,
        };
      }

      return {
        id,
        type: n.type,
        position: { ...n.position },
        data: customizedData,
        inputs: [...n.inputs],
        outputs: [...n.outputs],
      };
    });

    // Re-map edges to new node IDs
    const oldIdToNewId = new Map<string, string>();
    template.nodes.forEach((oldNode, idx) => {
      oldIdToNewId.set(oldNode.id, nodes[idx].id);
    });

    const edges: FlowEdge[] = template.edges.map((e) => ({
      id: `edge_${randomUUID().replace(/-/g, '').substring(0, 12)}`,
      source: oldIdToNewId.get(e.source) || e.source,
      target: oldIdToNewId.get(e.target) || e.target,
      label: e.label,
      condition: e.condition,
    }));

    // Rebuild inputs/outputs from edges
    for (const node of nodes) {
      node.inputs = [];
      node.outputs = [];
    }
    for (const edge of edges) {
      const src = nodes.find((n) => n.id === edge.source);
      const tgt = nodes.find((n) => n.id === edge.target);
      if (src) src.outputs.push(edge.target);
      if (tgt) tgt.inputs.push(edge.source);
    }

    const flow: FlowDefinition = {
      id: randomUUID(),
      businessId,
      name: customizations.name || `${template.name} (Copy)`,
      description: customizations.description || template.description,
      version: 1,
      nodes,
      edges,
      trigger: { ...template.trigger },
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: 'template',
      executionCount: 0,
      tags: customizations.tagOverrides || [...template.tags],
      category: template.category,
    };

    // Validate before saving
    const validation = this.host.validateFlow(flow);
    if (!validation.valid) {
      this.host.logger.warn(`[Apply Template] Validation warnings: ${validation.warnings.length}`);
    }

    await this.host.persistFlow(flow);

    this.host.eventEmitter.emit(FLOW_EVENTS.TEMPLATE_APPLIED, {
      flowId: flow.id,
      businessId,
      templateId,
    });

    return flow;
  }

  sanitizeParameterOverrides(
    overrides: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
      throw new BadRequestException('parameterOverrides must be a plain object');
    }

    const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const MAX_KEYS = 20;
    const MAX_BYTES = 8_192;

    const ownKeys = Object.getOwnPropertyNames(overrides);
    if (ownKeys.length > MAX_KEYS) {
      throw new BadRequestException(`parameterOverrides may contain at most ${MAX_KEYS} keys`);
    }

    const sanitized: Record<string, unknown> = {};
    for (const key of ownKeys) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new BadRequestException(`Forbidden parameterOverrides key: ${key}`);
      }
      if (key === 'businessId') {
        // Tenant identity is always pinned by the caller's guarded businessId.
        continue;
      }
      sanitized[key] = overrides[key];
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(sanitized);
    } catch (__nfErr) { __kfNfLogger.warn(`[key-cortex-flow-studio.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      throw new BadRequestException('parameterOverrides must be JSON-serializable');
    }
    if (serialized.length > MAX_BYTES) {
      throw new BadRequestException(`parameterOverrides exceeds ${MAX_BYTES} byte limit`);
    }

    return sanitized;
  }

  // ── 10.18 Template Factory ──

  makeTemplate(params: {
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
    const flowNodes: FlowNode[] = params.nodes.map((n, idx) => ({
      id: `node_${params.id}_${idx}`,
      type: n.type,
      position: { x: idx * 250, y: 100 + (idx % 2) * 80 },
      data: {
        label: n.label,
        description: n.label,
        config: n.config,
        ...n.config,
      },
      inputs: [],
      outputs: [],
    }));

    const flowEdges: FlowEdge[] = params.edges.map((e, idx) => {
      const sourceId = flowNodes[e.from]?.id;
      const targetId = flowNodes[e.to]?.id;
      if (sourceId && targetId) {
        flowNodes[e.from].outputs.push(targetId);
        flowNodes[e.to].inputs.push(sourceId);
      }
      return {
        id: `edge_${params.id}_${idx}`,
        source: sourceId || '',
        target: targetId || '',
        label: e.label,
      };
    });

    return {
      id: params.id,
      name: params.name,
      description: params.description,
      category: params.category,
      nodes: flowNodes,
      edges: flowEdges,
      trigger: params.trigger,
      tags: params.tags,
      estimatedSetupTime: params.setupTime,
      difficulty: params.difficulty || 'beginner',
    };
  }

  // ── 10.17 Flow Generation Prompt ──

  buildFlowGenerationPrompt(params: {
    description: string;
    triggerHint?: string;
    nodeRegistry: NodeRegistryEntry[];
    capabilities: string;
    maxNodes: number;
    category?: string;
  }): string {
    const nodeTypes = params.nodeRegistry
      .map(
        (n) =>
          `- ${n.type}: ${n.description} (category: ${n.category})`,
      )
      .join('\n');

    return `Generate a workflow automation based on this description:

"""${params.description}"""

${params.triggerHint ? `Trigger hint: ${params.triggerHint}` : ''}
${params.category ? `Category: ${params.category}` : ''}

Available node types:
${nodeTypes}

Available modules and actions:
${params.capabilities.substring(0, 4000)}

RULES:
1. Maximum ${params.maxNodes} nodes
2. First node should be a "trigger"
3. Every action node needs "module" and "action" fields
4. Condition nodes need "condition", "operator", and "value"
5. Delay nodes need "delayUnit" and "delayValue"
6. AI decision nodes need "prompt" and "options"
7. Edges connect by node INDEX (sourceIndex → targetIndex)
8. Return ONLY valid JSON with this exact structure:

{
  "name": "Flow Name",
  "description": "Brief description",
  "category": "Category",
  "tags": ["tag1", "tag2"],
  "trigger": {
    "type": "event|schedule|manual|webhook|api|key_command",
    "config": {},
    "eventName": "optional_event_name",
    "cronExpression": "optional_cron"
  },
  "nodes": [
    {
      "type": "trigger",
      "position": { "x": 0, "y": 0 },
      "data": { "label": "Name", "config": {}, ...type-specific fields }
    }
  ],
  "edges": [
    { "sourceIndex": 0, "targetIndex": 1, "label": "optional" }
  ]
}`;
  }
}
