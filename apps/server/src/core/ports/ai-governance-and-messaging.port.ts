/**
 * Hexagonal Architecture Ports for AI Oversight & Outbound Message Sending
 * (Dependency Inversion Principle — Wave 11B).
 *
 * Allows feature modules (`ingestion`, `communications`, etc.) to create/resolve
 * AI governance approvals and dispatch 1:1 outbound messages without importing
 * `AiModule`, `AiOversightService`, or `AiMessageSenderService` directly —
 * shattering bidirectional circular SCC edges against `modules/ai`.
 */

export const AI_OVERSIGHT_PORT = Symbol.for('KEYFLOWOS.PORT.AI_OVERSIGHT');
export const AI_MESSAGE_SENDER_PORT = Symbol.for('KEYFLOWOS.PORT.AI_MESSAGE_SENDER');

export interface AiApprovalItemInput {
  toolName: string;
  title: string;
  description?: string;
  rationale?: string;
  expectedBenefit?: string;
  risks?: string;
  inputPayload?: any;
  affectedEntities?: any;
  planId?: string;
  planStepId?: string;
  module?: string;
}

export interface AiOversightPort {
  createApprovalItem(
    businessId: string,
    data: AiApprovalItemInput,
  ): Promise<{ id: string; [key: string]: any }>;

  resolveApproval(
    approvalId: string,
    businessId: string,
    resolution: 'approved' | 'rejected' | 'deferred',
    resolvedByUserId: string,
  ): Promise<any>;
}

export interface AiSendMessageParams {
  businessId: string;
  contactId: string;
  channel: 'email' | 'whatsapp' | 'sms';
  subject?: string;
  body: string;
  fromName?: string;
}

export interface AiSendMessageResult {
  success: boolean;
  messageId?: string;
  channel: string;
  error?: string;
  /** EMAIL_ACCOUNT_NOT_CONNECTED or CONTACT_DO_NOT_CONTACT / CONSENT_REVOKED when blocked. */
  errorCode?: string;
}

export interface AiMessageSenderPort {
  sendMessage(params: AiSendMessageParams): Promise<AiSendMessageResult>;
}
