/**
 * D04 — Extracted Flow Tool Presentation Helpers (from FlowOrchestratorService).
 *
 * Pure, deterministic human-readable descriptions and success summaries for
 * KEY tool invocations. Zero side effects, zero DI dependencies.
 */

type UnknownRecord = Record<string, unknown>;

function str(val: unknown, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val);
}

function arrLen(val: unknown): number {
  return Array.isArray(val) ? val.length : 0;
}

function asRec(val: unknown): UnknownRecord {
  return val && typeof val === 'object' ? (val as UnknownRecord) : {};
}

export function describeFlowToolCall(toolName: string, rawArgs: UnknownRecord): string {
  const args = rawArgs ?? {};
  switch (toolName) {
    case 'crm_delete_contact':
      return `Delete contact (ID: ${str(args.contactId)})`;
    case 'commerce_delete_invoice':
      return `Delete invoice (ID: ${str(args.invoiceId)})`;
    case 'bookings_cancel_booking':
      return `Cancel booking (ID: ${str(args.bookingId)})`;
    case 'bookings_add_to_waitlist':
      return `Add contact ${str(args.contactId)} to waitlist for service ${str(args.serviceId)}`;
    case 'bookings_offer_waitlist_slot':
      return `Offer waitlist entry ${str(args.entryId)} the slot ${str(args.startTime)}`;
    case 'bookings_cancel_waitlist_entry':
      return `Cancel waitlist entry ${str(args.entryId)}`;
    case 'marketing_send_campaign':
      return `Send email campaign (ID: ${str(args.campaignId)}) to all eligible contacts`;
    case 'social_publish_post':
      return `Publish social media post (ID: ${str(args.postId)}) to connected channels`;
    case 'queue_campaign':
      return `Queue campaign (ID: ${str(args.campaignId)}) for sending at ${str(args.scheduledAt)}`;
    case 'send_message_with_approval':
      return `Send ${str(args.channel)} message to contact (ID: ${str(args.contactId)})`;
    case 'apply_storefront_recommendation':
      return `Update storefront product (ID: ${str(args.productId)})`;
    case 'enable_flow_with_approval':
      return `Enable automation playbook (ID: ${str(args.playbookId)})`;
    case 'update_status_with_confirmation':
      return `Bulk-update ${arrLen(args.ids)} ${str(args.entityType)}(s) to status "${str(args.newStatus)}"`;
    case 'create_followup_queue':
      return `Create follow-up tasks for stale contacts (${str(args.staleDays, '14')}+ days inactive)`;
    case 'content_create_request':
      return `Create content request: ${str(args.businessGoal)}`;
    case 'content_assign_request':
      return `Assign content request ${str(args.requestId)} to ${arrLen(args.teamMemberIds)} member(s)`;
    case 'content_transition_status':
      return `Transition content request ${str(args.requestId)} to "${str(args.newStatus)}"`;
    case 'content_submit_for_review':
      return `Submit content request ${str(args.requestId)} for review`;
    case 'content_upload_deliverables':
      return `Upload ${arrLen(args.fileIds)} deliverable(s) to content request ${str(args.requestId)}`;
    case 'content_deliver_request':
      return `Deliver content request ${str(args.requestId)}`;
    case 'call_create_task':
      return `Schedule call to contact ${str(args.contactId)}`;
    case 'call_log_outcome':
      return `Log call outcome: ${str(args.outcome)}`;
    case 'call_generate_script':
      return `Generate call script for call ${str(args.callLogId)}`;
    case 'call_schedule_followup':
      return `Schedule follow-up task from call ${str(args.callLogId)}`;
    case 'evidence_submit':
      return `Submit ${str(args.evidenceType)} evidence for ${str(args.linkedType)} ${str(args.linkedId)}`;
    case 'evidence_verify':
      return `Verify evidence ${str(args.evidenceId)}`;
    case 'approval_create_request':
      return `Create ${str(args.requestType)} approval request: ${str(args.title)}`;
    case 'approval_decide_step':
      return `${args.decision === 'approve' ? 'Approve' : 'Reject'} approval request ${str(args.approvalRequestId)}`;
    case 'drive_create_folder':
      return `Create Drive folder: ${str(args.name)}`;
    case 'drive_create_document':
      return `Create Drive document: ${str(args.title)}`;
    case 'calendar_create_event':
      return `Create calendar event: ${str(args.title)}`;
    case 'calendar_check_conflicts':
      return `Check calendar conflicts for ${str(args.startAt)} - ${str(args.endAt)}`;
    case 'time_start_timer':
      return `Start timer: ${str(args.description)}`;
    case 'time_stop_timer':
      return `Stop timer (ID: ${str(args.timeEntryId)})`;
    case 'time_log_entry':
      return `Log time entry: ${str(args.description)}`;
    case 'helpdesk_create_ticket':
      return `Create support ticket: ${str(args.title)}`;
    case 'helpdesk_update_ticket':
      return `Update ticket ${str(args.ticketId)} (${args.status ? `status → ${str(args.status)}` : ''}${args.priority ? `priority → ${str(args.priority)}` : ''})`;
    case 'finance_view_receivables':
      return 'View accounts receivable aging report';
    case 'finance_customer_balance':
      return `View customer balance (ID: ${str(args.contactId)})`;
    case 'finance_list_action_items':
      return 'List finance action items';
    case 'projects_update_task':
      return args.assigneeId !== undefined
        ? `Reassign project task ${str(args.taskId)} to ${str(args.assigneeId) || 'unassigned'}`
        : `Update project task ${str(args.taskId)}`;
    case 'projects_delete_task':
      return `Delete project task ${str(args.taskId)}`;
    case 'commerce_update_invoice':
      return `Update invoice ${str(args.invoiceId)}`;
    case 'commerce_update_product':
      return `Update product ${str(args.productId)}`;
    case 'commerce_send_invoice':
      return `Send invoice ${str(args.invoiceId)} to customer`;
    case 'marketing_update_campaign':
      return `Update campaign ${str(args.campaignId)}`;
    case 'social_update_post':
      return `Update social post ${str(args.postId)}`;
    case 'structure_create_delegation_rule':
      return `Create delegation rule: let position ${str(args.delegateId)} act for ${str(args.delegatorId)} on "${str(args.scope)}" up to tier ${str(args.maxTier)}`;
    case 'structure_update_delegation_rule':
      return `Update delegation rule ${str(args.ruleId)}`;
    default:
      return `Execute ${toolName.replace(/_/g, ' ')}`;
  }
}

export function formatFlowToolSuccess(toolName: string, rawResult: unknown): string {
  const result = asRec(rawResult);
  const contact = asRec(result.contact);
  const fieldsUpdated = Array.isArray(result.fieldsUpdated) ? result.fieldsUpdated.map(String).join(', ') : 'fields';

  switch (toolName) {
    case 'crm_create_contact':
      return `Contact created: ${str(contact.firstName)} ${str(contact.lastName)}.`;
    case 'commerce_create_invoice':
      return `Invoice ${str(result.invoiceNumber)} created.`;
    case 'bookings_create_booking':
      return `Booking confirmed for ${str(result.contactName, 'contact')} (ID: ${str(result.id)}).`;
    case 'marketing_send_campaign':
      return 'Campaign sent successfully.';
    case 'social_publish_post':
      return 'Post published.';
    case 'bookings_cancel_booking':
      return 'Booking cancelled.';
    case 'bookings_add_to_waitlist':
      return `Added ${str(result.contactName, 'contact')} to the waitlist (entry ${str(result.id)}).`;
    case 'bookings_offer_waitlist_slot':
      return `Offered slot to waitlist entry ${str(result.entryId)} (booking ${str(result.bookingId)}).`;
    case 'bookings_cancel_waitlist_entry':
      return `Waitlist entry ${str(result.entryId)} cancelled.`;
    case 'crm_delete_contact':
      return 'Contact deleted.';
    case 'create_task':
      return `Task created: "${str(result.title)}".`;
    case 'create_followup_queue':
      return `Created ${str(result.created, '0')} follow-up tasks.`;
    case 'tag_contact':
      return 'Tags updated for contact.';
    case 'segment_contacts':
      return `Segment "${str(result.segmentName)}" matched ${str(result.matchedCount, '0')} contacts.`;
    case 'queue_campaign':
      return 'Campaign queued for sending.';
    case 'send_message_with_approval':
      return `Message queued for ${str(result.contactName, 'contact')} via ${str(result.channel, 'email')}.`;
    case 'apply_storefront_recommendation':
      return `Product updated: ${fieldsUpdated} changed.`;
    case 'enable_flow_with_approval':
      return `Playbook "${str(result.name)}" enabled.`;
    case 'update_status_with_confirmation':
      return `Updated ${str(result.updatedCount, '0')} ${str(result.entityType, 'entity')}(s) to "${str(result.newStatus)}".`;
    case 'content_create_request':
      return `Content request created (ID: ${str(result.id)}, status: ${str(result.status, 'DRAFT')}).`;
    case 'content_assign_request':
      return `Content request assigned to ${arrLen(result.assignedTo)} member(s).`;
    case 'content_transition_status':
      return `Content request status updated to "${str(result.newStatus)}".`;
    case 'content_submit_for_review':
      return 'Content request submitted for review.';
    case 'content_upload_deliverables':
      return `${str(result.uploaded, '0')} deliverable(s) uploaded.`;
    case 'content_deliver_request':
      return 'Content request delivered.';
    case 'call_create_task':
      return `Call scheduled (ID: ${str(result.id)}).`;
    case 'call_log_outcome':
      return `Call outcome logged: ${str(result.outcome)}.`;
    case 'call_generate_script':
      return `Call script generated for call ${str(result.callLogId)}.`;
    case 'call_schedule_followup':
      return `Follow-up task created: "${str(result.title)}".`;
    case 'evidence_submit':
      return `Evidence submitted (ID: ${str(result.id)}).`;
    case 'evidence_verify':
      return 'Evidence verified.';
    case 'approval_create_request':
      return `Approval request created (ID: ${str(result.id)}, status: ${str(result.status)}).`;
    case 'approval_decide_step':
      return `Approval ${str(result.decision)}d. Request status: ${str(result.newStatus)}.`;
    case 'drive_create_folder':
      return `Drive folder created: ${str(result.name)}.`;
    case 'drive_create_document':
      return `Drive document created: ${str(result.title)}.`;
    case 'calendar_create_event':
      return `Calendar event created: ${str(result.title)}.`;
    case 'calendar_check_conflicts':
      return result.hasConflict ? `Found ${arrLen(result.conflicts)} conflict(s).` : 'No conflicts found.';
    case 'time_start_timer':
      return `Timer started (ID: ${str(result.id)}).`;
    case 'time_stop_timer':
      return `Timer stopped. Duration: ${str(result.durationMinutes, '0')} minutes.`;
    case 'time_log_entry':
      return `Time entry logged: ${str(result.durationMinutes, '0')} minutes.`;
    case 'helpdesk_create_ticket':
      return `Support ticket created: ${str(result.title)} (${str(result.status)}).`;
    case 'helpdesk_update_ticket':
      return `Ticket updated. Status: ${str(result.status)}.`;
    case 'finance_view_receivables':
      return `AR Report: $${str(result.totalOutstanding, '0')} outstanding. Current: $${str(result.current, '0')}, 1-30d: $${str(result.overdue1_30, '0')}, 31-60d: $${str(result.overdue31_60, '0')}, 61-90d: $${str(result.overdue61_90, '0')}, 90d+: $${str(result.overdue90plus, '0')}.`;
    case 'finance_customer_balance':
      return `Customer balance: $${str(result.outstanding, '0')} outstanding ($${str(result.totalInvoiced, '0')} invoiced, $${str(result.totalPaid, '0')} paid).`;
    case 'finance_list_action_items':
      return `Found ${str(result.total, '0')} finance action item(s).`;
    case 'projects_update_task':
      return `Project task updated: ${str(result.title)}.`;
    case 'projects_delete_task':
      return 'Project task deleted.';
    case 'commerce_update_invoice':
      return `Invoice updated. Status: ${str(result.status)}.`;
    case 'commerce_update_product':
      return `Product updated: ${fieldsUpdated} changed.`;
    case 'commerce_send_invoice':
      return `Invoice sent. Status: ${str(result.status)}.`;
    case 'marketing_update_campaign':
      return `Campaign updated: ${str(result.name)}.`;
    case 'social_update_post':
      return `Social post updated. Status: ${str(result.status)}.`;
    default:
      return 'Action completed.';
  }
}
