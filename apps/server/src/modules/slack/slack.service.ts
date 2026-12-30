import { Injectable, Logger } from '@nestjs/common';
import { PinnedDispatcher, resolvePublicAddress } from '../../core/security/outbound-address';

export interface SlackMessageBlock {
  type: 'section' | 'divider' | 'header' | 'context';
  text?: { type: 'mrkdwn' | 'plain_text'; text: string };
  fields?: Array<{ type: 'mrkdwn'; text: string }>;
}

export interface SlackMessagePayload {
  text: string;
  blocks?: SlackMessageBlock[];
  username?: string;
  icon_emoji?: string;
}

@Injectable()
export class SlackService {
  private readonly logger = new Logger(SlackService.name);

  async sendWebhook(webhookUrl: string, payload: SlackMessagePayload): Promise<{ success: boolean; error?: string }> {
    let dispatcher: PinnedDispatcher | undefined;
    try {
      let parsed: URL;
      try {
        parsed = new URL(webhookUrl);
      } catch {
        throw new Error('Invalid Slack webhook URL');
      }
      if (
        parsed.protocol !== 'https:' ||
        parsed.hostname.toLowerCase() !== 'hooks.slack.com' ||
        parsed.port !== '' ||
        !parsed.pathname.startsWith('/services/')
      ) {
        throw new Error('Slack webhook URL must use https://hooks.slack.com/services/...');
      }

      const checked = await resolvePublicAddress(parsed.hostname);
      dispatcher = new PinnedDispatcher(checked);

      const response = await fetch(parsed.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        dispatcher,
      } as RequestInit);

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        this.logger.warn(`Slack webhook returned ${response.status}: ${text.slice(0, 200)}`);
        throw new Error(`Slack webhook returned ${response.status}`);
      }

      this.logger.log('Slack message sent to hooks.slack.com');
      return { success: true };
    } catch (err: any) {
      const message = (err as Error).message;
      this.logger.error(`Slack webhook failed: ${message}`);
      return { success: false, error: message };
    } finally {
      if (dispatcher) {
        await dispatcher.close().catch(() => {});
      }
    }
  }

  private escapeSlackMrkdwn(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  private sanitizeHttpsUrl(rawUrl: string): string | null {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'https:') return null;
      const href = parsed.toString();
      if (/[<>|\r\n]/.test(href)) return null;
      return href;
    } catch {
      return null;
    }
  }

  formatEscalationMessage(params: {
    businessName: string;
    type: string;
    planId?: string;
    stepId?: string;
    toolName?: string;
    error?: string;
    message?: string;
    recentFailures?: number;
  }): SlackMessagePayload {
    const safeBusinessName = this.escapeSlackMrkdwn(params.businessName);
    const appBase = (
      process.env.FRONTEND_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://app.keyflowos.com'
    ).replace(/\/+$/, '');
    const operationsUrl = this.sanitizeHttpsUrl(`${appBase}/app/operations`) ?? 'https://app.keyflowos.com/app/operations';

    const blocks: SlackMessageBlock[] = [
      {
        type: 'header',
        text: { type: 'plain_text', text: `🚨 KeyFlow AI Alert: ${params.type}` },
      },
      { type: 'divider' },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `*Business:* ${safeBusinessName}` },
      },
    ];

    if (params.planId) {
      blocks.push({
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Plan:*\n${this.escapeSlackMrkdwn(params.planId)}` },
          { type: 'mrkdwn', text: `*Step:*\n${this.escapeSlackMrkdwn(params.stepId ?? 'N/A')}` },
        ],
      });
    }

    if (params.toolName) {
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text: `*Tool:* \`${this.escapeSlackMrkdwn(params.toolName)}\`` },
      });
    }

    if (params.error) {
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text: `*Error:*\n\`\`\`${this.escapeSlackMrkdwn(params.error.slice(0, 500))}\`\`\`` },
      });
    }

    if (params.message) {
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text: `*Message:*\n${this.escapeSlackMrkdwn(params.message)}` },
      });
    }

    if (params.recentFailures) {
      blocks.push({
        type: 'context',
        text: { type: 'mrkdwn', text: `Recent failures (1h): *${params.recentFailures}*` },
      });
    }

    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `<${operationsUrl}|View Operations Feed>` },
    });

    return {
      text: `KeyFlow AI Alert: ${params.type} for ${params.businessName}`,
      blocks,
      username: 'KeyFlow AI',
      icon_emoji: ':robot_face:',
    };
  }

  formatNotificationMessage(params: {
    businessName: string;
    title: string;
    description: string;
    actionUrl?: string;
    priority: 'low' | 'normal' | 'high' | 'critical';
  }): SlackMessagePayload {
    const emoji = { low: ':information_source:', normal: ':white_check_mark:', high: ':warning:', critical: ':fire:' };

    const blocks: SlackMessageBlock[] = [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `${emoji[params.priority]} *${this.escapeSlackMrkdwn(params.title)}*` },
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: this.escapeSlackMrkdwn(params.description) },
      },
    ];

    const safeActionUrl = params.actionUrl ? this.sanitizeHttpsUrl(params.actionUrl) : null;
    if (safeActionUrl) {
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text: `<${safeActionUrl}|Take Action>` },
      });
    }

    return {
      text: `${params.title} — ${params.businessName}`,
      blocks,
      username: 'KeyFlow AI',
      icon_emoji: ':robot_face:',
    };
  }
}
