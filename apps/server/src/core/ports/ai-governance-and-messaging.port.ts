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
export const CONNECTOR_INTELLIGENCE_PORT = Symbol.for('KEYFLOWOS.PORT.CONNECTOR_INTELLIGENCE');
export const DEFAULT_TRIGGERS_PORT = Symbol.for('KEYFLOWOS.PORT.DEFAULT_TRIGGERS');
export const FLOW_ORCHESTRATOR_PORT = Symbol.for('KEYFLOWOS.PORT.FLOW_ORCHESTRATOR');
export const KEY_TOOL_SIGHT_PORT = Symbol.for('KEYFLOWOS.PORT.KEY_TOOL_SIGHT');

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

  resolveApprovalByAssignment(
    approvalId: string,
    businessId: string,
    assignmentId: string,
    decision: 'approved' | 'rejected',
  ): Promise<any>;
}

export interface ConnectorIntelligencePort {
  syncGoogleDrive(businessId: string): Promise<Record<string, any>>;
}

export interface DefaultTriggersPort {
  seedForBusiness(businessId: string): Promise<any>;
}

export interface FlowOrchestratorPort {
  getConversationHistory(businessId: string, sessionId: string): Promise<any[]>;
  chat(...args: any[]): Promise<{ reply: string; sessionId?: string; [key: string]: any }>;
}

export interface KeyToolSightPort {
  resolveKeyToolSight(prisma: any, businessId: string, options?: any): Promise<any>;
  memberlessHandoffOffered(sight: any): boolean;
  readBusinessContactRoute(prisma: any, businessId: string): Promise<{
    phone?: string | null;
    email?: string | null;
    website?: string | null;
  }>;
  withoutFollowUpPromises(
    text: string,
    route: { phone?: string | null; email?: string | null; website?: string | null },
  ): string;
}

let registeredKeyToolSightPort: KeyToolSightPort | null = null;

export function registerKeyToolSightPort(port: KeyToolSightPort): void {
  registeredKeyToolSightPort = port;
}

export function getRegisteredKeyToolSightPort(): KeyToolSightPort | null {
  return registeredKeyToolSightPort;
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
