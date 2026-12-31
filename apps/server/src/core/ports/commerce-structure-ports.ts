/**
 * Hexagonal Architecture Ports for Commerce & Structure (Dependency Inversion — Wave 11A).
 *
 * Contracts intentionally omit index signatures so concrete NestJS services
 * (`GmailService`, `CommerceService`, `StaffChatBridgeService`) remain strictly
 * structurally assignable to their port interfaces in both production and test builds.
 */

export const GMAIL_PORT = Symbol.for('KEYFLOWOS.PORT.GMAIL');
export const COMMERCE_INVOICE_PORT = Symbol.for('KEYFLOWOS.PORT.COMMERCE_INVOICE');
export const STAFF_CHAT_BRIDGE_PORT = Symbol.for('KEYFLOWOS.PORT.STAFF_CHAT_BRIDGE');

export interface GmailPort {
  getGmailStatus(businessId: string): Promise<{
    connected: boolean;
    email?: string | null;
  }>;

  sendEmail(params: {
    businessId: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): Promise<{ messageId?: string }>;

  assertConnectAuthority(
    businessId: string,
    actor: { id?: string; role?: string } | undefined,
  ): Promise<void>;

  disconnectGmail(
    businessId: string,
    actor: { id?: string; role?: string } | undefined,
  ): Promise<void>;

  stagePendingTokens(
    binding: { businessId: string; userId: string; nonce: string },
    accountEmail: string,
    tokens: { access_token: string; refresh_token?: string; expires_in?: number },
    origin?: {
      source?: 'gmail' | 'google-suite';
      verification?: { ok: boolean; account: string | null; error: string | null } | null;
    },
  ): Promise<{ pendingId: string; accountEmail: string; expiresAt: Date }>;
}

export interface CommerceInvoicePort {
  createInvoice(input: {
    businessId: string;
    contactId?: string;
    items: Array<{ description: string; quantity: number; unitPrice: number }>;
    notes?: string;
  }): Promise<{ id: string }>;
}

export interface StaffChatBridgePort {
  routeInboundMessage(
    businessId: string,
    fromPhone: string,
    body: string,
    channel: 'whatsapp' | 'sms',
    externalId?: string | null,
  ): Promise<{ handled: boolean; reply?: string }>;
}
