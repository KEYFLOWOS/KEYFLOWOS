/**
 * Hexagonal Architecture Platform Ports (Dependency Inversion Principle — Wave 10E).
 *
 * Contracts intentionally omit index signatures so concrete NestJS services
 * (`BusinessEventService`, `TransactionalEmailService`, `KeyInboxService`) remain
 * strictly structurally assignable in both production and spec TypeScript builds.
 */

export const BUSINESS_EVENT_PORT = Symbol.for('KEYFLOWOS.PORT.BUSINESS_EVENT');
export const TRANSACTIONAL_EMAIL_PORT = Symbol.for('KEYFLOWOS.PORT.TRANSACTIONAL_EMAIL');
export const KEY_INBOX_PORT = Symbol.for('KEYFLOWOS.PORT.KEY_INBOX');

export type EventSource = 'web' | 'mobile' | 'email' | 'whatsapp' | 'api' | 'worker' | 'ai';

export interface BusinessEventPort {
  emit(input: {
    businessId: string;
    eventType: string;
    subjectType: string;
    subjectId: string;
    actorType: string;
    actorId?: string;
    action?: string;
    source?: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }): Promise<unknown>;
  getTimeline?(
    businessId: string,
    subjectType: string,
    subjectId: string,
    limit?: number,
    options?: unknown,
  ): Promise<unknown>;
}

export interface TransactionalEmailPort {
  send(input: {
    businessId: string;
    type: string;
    recipientEmail: string;
    recipientName?: string;
    templateData?: Record<string, unknown>;
  }): Promise<{ status?: string } | void>;
}

export interface KeyInboxPort {
  upsertThread(input: {
    businessId: string;
    channel: string;
    externalThreadId?: string | null;
    contactId?: string | null;
    subject?: string | null;
    status?: 'OPEN' | 'WAITING' | 'DONE' | 'ARCHIVED';
    priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
    metadata?: Record<string, unknown>;
  }): Promise<{ id: string }>;

  addMessage(input: {
    businessId: string;
    threadId?: string;
    channel: string;
    direction: 'INBOUND' | 'OUTBOUND';
    senderName?: string | null;
    senderHandle?: string | null;
    senderEmail?: string | null;
    senderPhone?: string | null;
    contentText?: string | null;
    contentHtml?: string | null;
    attachments?: Record<string, unknown>[];
    externalMessageId?: string | null;
    receivedAt?: Date | null;
    sentAt?: Date | null;
    sendStatus?: string | null;
    providerMessageId?: string | null;
    sendError?: string | null;
    sentByUserId?: string | null;
    sentVia?: string | null;
    metadata?: Record<string, unknown>;
    skipAnalysis?: boolean;
  }): Promise<{ message: { id: string } }>;
}
