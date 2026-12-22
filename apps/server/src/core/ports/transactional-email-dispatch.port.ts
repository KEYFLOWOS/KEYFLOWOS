/**
 * Typed transactional email dispatch contract sharing the canonical
 * `KEYFLOWOS.PORT.TRANSACTIONAL_EMAIL` symbol provided globally by
 * `NotificationsModule`, including optional `contactId` and `dedupeKey`
 * fields supported by `TransactionalEmailService.send()`.
 */
import { TRANSACTIONAL_EMAIL_PORT } from './platform-ports';

export { TRANSACTIONAL_EMAIL_PORT };

export interface TransactionalEmailDispatchPort {
  send(input: {
    businessId: string;
    type: string;
    recipientEmail: string;
    recipientName?: string;
    contactId?: string;
    dedupeKey?: string;
    templateData?: Record<string, unknown>;
  }): Promise<{ status?: string } | void>;
}
