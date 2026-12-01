import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { ConnectorCommand, ConnectorResult } from '../key-cortex-connector.types';
import { connectorOk, connectorFail } from '../key-cortex-connector.utils';
import {
  CommunicationsService,
  SendMessageInput,
  SendBroadcastInput,
  SendReplyInput,
  ConversationInput,
  GetConversationInput,
  CreateTemplateInput,
  DeleteTemplateInput,
} from '../../communications/communications.service';
import { KeyActionBoundaryService } from '../../key-autonomy/action-boundary/key-action-boundary.service';

/**
 * Typed adapter that exposes the communications methods expected by
 * KeyCortexConnectorService.  All methods delegate directly to
 * CommunicationsService; this adapter exists only to remove the
 * `(this.communications as any)` cast used by getFullContext.
 */
@Injectable()
export class CommunicationsAdapterService {
  constructor(
    @Inject(forwardRef(() => CommunicationsService)) private readonly communications: CommunicationsService,
    @Inject(forwardRef(() => KeyActionBoundaryService)) private readonly actionBoundary: KeyActionBoundaryService,
  ) {}

  /**
   * IA-012 F3: Propose a governed outbound message (`key_cortex_outbound_message`).
   * Creates a fingerprinted PENDING KeyActionProposal that an authorized approver
   * (or business owner per D-380) approves before sendMessage/sendWhatsapp/sendEmail runs.
   */
  async proposeOutboundMessage(input: {
    businessId: string;
    channel: 'email' | 'sms' | 'whatsapp';
    contactId: string;
    principalUserId: string;
    summary?: string;
  }) {
    return this.actionBoundary.prepareGovernedEffect(
      input.businessId,
      'key_cortex_outbound_message',
      { channel: input.channel, target: input.contactId },
      {
        surface: 'PROPOSAL',
        principalUserId: input.principalUserId,
        title: `Outbound ${input.channel} message to ${input.contactId}`,
        summary: input.summary ?? `Outbound ${input.channel} message`,
      },
    );
  }

  async sendMessage(
    input: SendMessageInput & { actionId?: string | null; principalUserId?: string | null },
  ) {
    const { actionId, principalUserId, ...sendInput } = input;
    const { result } = await this.actionBoundary.admitGovernedEffect(
      sendInput.businessId,
      'key_cortex_outbound_message',
      { channel: sendInput.channel, target: sendInput.contactId },
      {
        surface: actionId || principalUserId ? 'PROPOSAL' : 'PRO_AUTO_MONITOR',
        principalUserId: principalUserId ?? null,
        actionId: actionId ?? null,
        policyToolName: 'comms_send_message',
      },
      async () => this.communications.sendMessage(sendInput),
    );
    return result;
  }

  async sendWhatsapp(
    input: Omit<SendMessageInput, 'channel' | 'subject'> & {
      actionId?: string | null;
      principalUserId?: string | null;
    },
  ) {
    const { actionId, principalUserId, ...sendInput } = input;
    const { result } = await this.actionBoundary.admitGovernedEffect(
      sendInput.businessId,
      'key_cortex_outbound_message',
      { channel: 'whatsapp', target: sendInput.contactId },
      {
        surface: actionId || principalUserId ? 'PROPOSAL' : 'PRO_AUTO_MONITOR',
        principalUserId: principalUserId ?? null,
        actionId: actionId ?? null,
        policyToolName: 'comms_send_whatsapp',
      },
      async () => this.communications.sendWhatsapp(sendInput),
    );
    return result;
  }

  async sendEmail(
    input: Omit<SendMessageInput, 'channel'> & {
      actionId?: string | null;
      principalUserId?: string | null;
    },
  ) {
    const { actionId, principalUserId, ...sendInput } = input;
    const { result } = await this.actionBoundary.admitGovernedEffect(
      sendInput.businessId,
      'key_cortex_outbound_message',
      { channel: 'email', target: sendInput.contactId },
      {
        surface: actionId || principalUserId ? 'PROPOSAL' : 'PRO_AUTO_MONITOR',
        principalUserId: principalUserId ?? null,
        actionId: actionId ?? null,
        policyToolName: 'comms_send_email',
      },
      async () => this.communications.sendEmail(sendInput),
    );
    return result;
  }

  async createTemplate(input: CreateTemplateInput) {
    return this.communications.createTemplate(input);
  }

  async getConversation(input: GetConversationInput) {
    return this.communications.getConversation(input);
  }

  async sendBroadcast(input: SendBroadcastInput) {
    const { result } = await this.actionBoundary.admitGovernedEffect(
      input.businessId,
      'proactive_digest_delivery',
      { digestType: 'broadcast', periodLabel: input.channel, recipientCount: 1 },
      {
        surface: input.sender?.id ? 'PROPOSAL' : 'PRO_AUTO_MONITOR',
        principalUserId: input.sender?.id ?? null,
        policyToolName: 'comms_send_broadcast',
      },
      async () => this.communications.sendBroadcast(input),
    );
    return result;
  }

  async markRead(input: ConversationInput) {
    return this.communications.markRead(input);
  }

  async archiveConversation(input: ConversationInput) {
    return this.communications.archiveConversation(input);
  }

  async sendReply(input: SendReplyInput) {
    return this.communications.sendReply(input);
  }

  async deleteTemplate(input: DeleteTemplateInput) {
    return this.communications.deleteTemplate(input);
  }

  async getUnreadConversations(input: { businessId: string; limit?: number }) {
    return this.communications.getUnreadConversations(input);
  }

  async execute(command: ConnectorCommand): Promise<ConnectorResult> {
    const start = Date.now();
    const actionId =
      typeof command.parameters.actionId === 'string' && command.parameters.actionId.trim().length > 0
        ? command.parameters.actionId.trim()
        : null;
    const principalUserId =
      typeof command.userId === 'string' && command.userId.trim().length > 0 ? command.userId.trim() : null;
    switch (command.action) {
      case 'send_message': {
        const msg = await this.sendMessage({
          businessId: command.businessId,
          contactId: command.parameters.contactId as string,
          channel: command.parameters.channel as 'email' | 'sms' | 'whatsapp',
          body: command.parameters.body as string,
          templateId: command.parameters.templateId as string,
          attachments: command.parameters.attachments as string[],
          scheduledAt: command.parameters.scheduledAt as string,
          actionId,
          principalUserId,
        });
        return connectorOk(command, start, msg);
      }
      case 'send_whatsapp': {
        const wa = await this.sendWhatsapp({
          businessId: command.businessId,
          contactId: command.parameters.contactId as string,
          body: command.parameters.body as string,
          templateId: command.parameters.templateId as string,
          actionId,
          principalUserId,
        });
        return connectorOk(command, start, wa);
      }
      case 'send_email': {
        const email = await this.sendEmail({
          businessId: command.businessId,
          contactId: command.parameters.contactId as string,
          subject: command.parameters.subject as string,
          body: command.parameters.body as string,
          attachments: command.parameters.attachments as string[],
          actionId,
          principalUserId,
        });
        return connectorOk(command, start, email);
      }
      case 'create_template': {
        const template = await this.createTemplate({
          businessId: command.businessId,
          name: command.parameters.name as string,
          channel: command.parameters.channel as string,
          subject: command.parameters.subject as string,
          body: command.parameters.body as string,
          variables: command.parameters.variables as string[],
        });
        return connectorOk(command, start, template);
      }
      case 'get_conversation': {
        const conv = await this.getConversation({
          businessId: command.businessId,
          contactId: command.parameters.contactId as string,
          channel: (command.parameters.channel as 'email' | 'sms' | 'whatsapp' | undefined) || 'all',
          limit: (command.parameters.limit as number) || 50,
        });
        return connectorOk(command, start, conv);
      }
      case 'send_broadcast': {
        const broadcast = await this.sendBroadcast({
          businessId: command.businessId,
          segment: command.parameters.segment as string,
          channel: command.parameters.channel as 'email' | 'sms' | 'whatsapp',
          body: command.parameters.body as string,
          templateId: command.parameters.templateId as string,
          // SWEEP-P0-FOLLOWUP (WH3-1): the command's member is a receiver of the audience too.
          sender: typeof command.userId === 'string' && command.userId ? { id: command.userId } : null,
        });
        return connectorOk(command, start, broadcast);
      }
      case 'mark_read': {
        const marked = await this.markRead({
          businessId: command.businessId,
          conversationId: command.parameters.conversationId as string,
        });
        return connectorOk(command, start, marked);
      }
      case 'archive_conversation': {
        const archived = await this.archiveConversation({
          businessId: command.businessId,
          conversationId: command.parameters.conversationId as string,
        });
        return connectorOk(command, start, archived);
      }
      case 'send_reply': {
        const reply = await this.sendReply({
          businessId: command.businessId,
          conversationId: command.parameters.conversationId as string,
          body: command.parameters.body as string,
          attachments: command.parameters.attachments as string[],
        });
        return connectorOk(command, start, reply);
      }
      case 'delete_template': {
        await this.deleteTemplate({
          businessId: command.businessId,
          templateId: command.parameters.templateId as string,
        });
        return connectorOk(command, start, { deleted: true });
      }
      default:
        return connectorFail(command, start, `Unknown communications action: ${command.action}`);
    }
  }
}
