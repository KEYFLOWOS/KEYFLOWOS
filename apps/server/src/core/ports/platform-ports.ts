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
export const NOTIFICATIONS_PORT = Symbol.for('KEYFLOWOS.PORT.NOTIFICATIONS');
export const BLUEPRINT_INTEGRITY_PORT = Symbol.for('KEYFLOWOS.PORT.BLUEPRINT_INTEGRITY');
export const IDENTITY_BOOTSTRAP_PORT = Symbol.for('KEYFLOWOS.PORT.IDENTITY_BOOTSTRAP');
export const GOOGLE_TOKEN_PORT = Symbol.for('KEYFLOWOS.PORT.GOOGLE_TOKEN');
export const PROJECTS_PORT = Symbol.for('KEYFLOWOS.PORT.PROJECTS');
export const COMMUNICATIONS_PORT = Symbol.for('KEYFLOWOS.PORT.COMMUNICATIONS');
export const GENOME_SIGNAL_PORT = Symbol.for('KEYFLOWOS.PORT.GENOME_SIGNAL');
export const APPROVAL_REQUEST_PORT = Symbol.for('KEYFLOWOS.PORT.APPROVAL_REQUEST');
export const CALENDAR_PORT = Symbol.for('KEYFLOWOS.PORT.CALENDAR');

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

export interface NotificationsPort {
  create(input: {
    businessId: string;
    type: string;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
  }): Promise<unknown>;
}

export interface BlueprintIntegrityPort {
  calculateGenomeIntegrity(businessId: string): Promise<{
    threePillarMinimumMet: boolean;
    genomeIntegrity: number;
    genomeDnaScores: Record<string, number>;
  }>;
}

export interface IdentityBootstrapPort {
  bootstrapUser(input: {
    userId: string;
    email: string;
    username?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{
    user: { id: string; email?: string };
    business: { id: string; name?: string };
  }>;
}

export interface GoogleTokenFields {
  access:
    | 'gmailAccessToken'
    | 'calendarAccessToken'
    | 'driveAccessToken'
    | 'formsAccessToken'
    | 'contactsAccessToken'
    | 'bpAccessToken';
  refresh:
    | 'gmailRefreshToken'
    | 'calendarRefreshToken'
    | 'driveRefreshToken'
    | 'formsRefreshToken'
    | 'contactsRefreshToken'
    | 'bpRefreshToken';
  expiry:
    | 'gmailTokenExpiry'
    | 'calendarTokenExpiry'
    | 'driveTokenExpiry'
    | 'formsTokenExpiry'
    | 'contactsTokenExpiry'
    | 'bpTokenExpiry';
}

export interface GoogleTokenPort {
  getValidAccessToken(
    businessId: string,
    fields: GoogleTokenFields,
    label: string,
  ): Promise<string>;
}

export interface ProjectsPort {
  addTask(
    businessId: string,
    projectId: string,
    body: {
      title: string;
      description?: string;
      priority?: string;
      dueDate?: string;
      assigneeId?: string | null;
    },
  ): Promise<unknown>;
  updateTask(
    businessId: string,
    taskId: string,
    body: {
      title?: string;
      description?: string;
      isCompleted?: boolean;
      priority?: string;
      dueDate?: string | null;
      sortOrder?: number;
      assigneeId?: string | null;
      estimatedHours?: number | null;
      trackedHours?: number;
      evidenceIds?: string[];
      status?: string;
      position?: number;
    },
    actorId?: string | null,
  ): Promise<{ id: string; title: string; assigneeId?: string | null } & Record<string, unknown>>;
  deleteTask(businessId: string, taskId: string): Promise<unknown>;
  getProjectBudget(
    projectId: string,
    businessId: string,
    viewer: { viewerUserId?: string | null },
  ): Promise<unknown>;
  getProjectTimeline(projectId: string, businessId: string): Promise<unknown>;
}

export interface CommunicationsPort {
  sendBroadcast(input: {
    businessId: string;
    segment: string;
    channel: 'email' | 'whatsapp' | 'sms';
    body: string;
    templateId?: string;
    sender?: { id: string; role?: string } | null;
  }): Promise<unknown>;
}

export interface GenomeSignalPort {
  createSignal(input: {
    businessId: string;
    sourceModule: string;
    sourceEntityType: string;
    sourceEntityId: string;
    signalType: string;
    section: string;
    domain: string;
    field: string;
    proposedValue: unknown;
    reason: string;
    evidence?: Array<{
      sourceModule: string;
      sourceEntityType: string;
      sourceEntityId: string;
      summary: string;
      evidenceStrength?: number;
    }>;
    confidence?: number;
  }): Promise<unknown>;
}

export interface ApprovalRequestPort {
  createRequest(input: {
    businessId: string;
    requestType: string;
    requesterId: string;
    title: string;
    description?: string;
    payload?: Record<string, unknown>;
    steps: Array<{ stepOrder: number; approverId: string }>;
  }): Promise<unknown>;
}

export interface CalendarPortEvent {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  allDay: boolean;
  htmlLink?: string;
  location?: string;
  organizer?: string;
  attendees?: Array<string | { email: string; displayName?: string }>;
}

export interface CalendarPort {
  listCalendarEvents(
    businessId: string,
    timeMin: string,
    timeMax: string,
  ): Promise<CalendarPortEvent[]>;
}
