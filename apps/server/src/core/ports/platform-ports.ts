/**
 * Hexagonal Architecture Platform Ports (Dependency Inversion Principle — Wave 10E).
 *
 * Breaks circular NestJS module SCC edges by allowing feature modules (`evidence`,
 * `google-drive`, `social`, etc.) to depend on pure interfaces in `core/ports/`
 * while `@Global()` provider modules register `useExisting` bindings to their
 * canonical services.
 */

export const BUSINESS_EVENT_PORT = Symbol.for('KEYFLOWOS.PORT.BUSINESS_EVENT');
export const TRANSACTIONAL_EMAIL_PORT = Symbol.for('KEYFLOWOS.PORT.TRANSACTIONAL_EMAIL');
export const KEY_INBOX_PORT = Symbol.for('KEYFLOWOS.PORT.KEY_INBOX');

export interface BusinessEventPort {
  emit(input: {
    businessId: string;
    eventType: string;
    subjectType?: string;
    subjectId?: string;
    actorType?: string;
    actorId?: string;
    action?: string;
    source?: string;
    metadata?: Record<string, unknown>;
    [key: string]: unknown;
  }): Promise<unknown>;
}

export interface TransactionalEmailPort {
  send(input: {
    businessId: string;
    type: string;
    recipientEmail: string;
    recipientName?: string;
    templateData?: Record<string, unknown>;
    [key: string]: unknown;
  }): Promise<{ status?: string; [key: string]: unknown } | void>;
}

export interface KeyInboxPort {
  upsertThread(input: {
    businessId: string;
    channel: string;
    externalThreadId: string;
    contactId?: string | null;
    subject?: string | null;
    participantHandle?: string | null;
    participantName?: string | null;
    [key: string]: unknown;
  }): Promise<{ id: string; [key: string]: unknown }>;

  addMessage(input: {
    businessId: string;
    threadId: string;
    channel: string;
    direction: 'INBOUND' | 'OUTBOUND';
    body?: string | null;
    contentText?: string | null;
    senderName?: string | null;
    senderHandle?: string | null;
    externalMessageId?: string | null;
    metadata?: Record<string, unknown> | null;
    [key: string]: unknown;
  }): Promise<{ message: { id: string; [key: string]: unknown }; [key: string]: unknown }>;
}
