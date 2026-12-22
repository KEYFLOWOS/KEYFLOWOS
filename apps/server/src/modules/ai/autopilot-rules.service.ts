import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface AutopilotRule {
  id: string;
  ruleType: string;
  enabled: boolean;
  config?: Record<string, unknown>;
}

export interface UpdateAutopilotRuleResult {
  success: true;
  rule: AutopilotRule;
}

export const KNOWN_AUTOPILOT_RULES = [
  { id: 'booking_reminders', ruleType: 'Auto booking reminders' },
  { id: 'review_requests', ruleType: 'Auto review requests' },
  { id: 'invoice_reminders', ruleType: 'Auto invoice reminders' },
  { id: 'lead_followup_drafts', ruleType: 'Auto lead follow-up drafts' },
  { id: 'abandoned_quote_alerts', ruleType: 'Auto abandoned quote alerts' },
  { id: 'low_stock_warnings', ruleType: 'Auto low-stock warnings' },
  { id: 'weekly_reports', ruleType: 'Auto weekly reports' },
] as const;

export type KnownAutopilotRuleId = (typeof KNOWN_AUTOPILOT_RULES)[number]['id'];

const KNOWN_RULE_BY_ID = new Map<string, (typeof KNOWN_AUTOPILOT_RULES)[number]>(
  KNOWN_AUTOPILOT_RULES.map((rule) => [rule.id, rule]),
);

function asPrefsRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return { ...(raw as Record<string, unknown>) };
}

/**
 * FU-L-094 (D-233, RND-G G-NEW-1) & FU-L-095 (RND-G G-NEW-2):
 * - Only the seven allowlisted rule ids may be written into `aiPreferences`.
 * - `updateRule` reads and updates `aiPreferences` under a row lock and returns
 *   only `{ success: true, rule }`, never the full `BusinessBlueprint` row
 *   (which contains revenue/financial sections restricted under D-233).
 * - `getRules` reads back every allowlisted rule's persisted boolean value.
 */
@Injectable()
export class AutopilotRulesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getRules(businessId: string): Promise<AutopilotRule[]> {
    const bp = await this.prisma.client.businessBlueprint.findUnique({
      where: { businessId },
      select: { aiPreferences: true },
    });
    const prefs = asPrefsRecord(bp?.aiPreferences);
    return KNOWN_AUTOPILOT_RULES.map((rule) => {
      let enabled = true;
      if (typeof prefs[rule.id] === 'boolean') {
        enabled = prefs[rule.id] as boolean;
      } else if (rule.id === 'booking_reminders' && typeof prefs.notifyOnRecommendations === 'boolean') {
        enabled = prefs.notifyOnRecommendations;
      }
      return {
        id: rule.id,
        ruleType: rule.ruleType,
        enabled,
      };
    });
  }

  async updateRule(
    businessId: string,
    ruleId: string,
    enabled: boolean,
  ): Promise<UpdateAutopilotRuleResult> {
    const knownRule = typeof ruleId === 'string' ? KNOWN_RULE_BY_ID.get(ruleId) : undefined;
    if (!knownRule) {
      throw new BadRequestException('Unknown autopilot rule');
    }
    if (typeof enabled !== 'boolean') {
      throw new BadRequestException('Autopilot rule enabled flag must be a boolean');
    }

    const write = async (client: typeof this.prisma.client) => {
      if (typeof client.$queryRaw === 'function') {
        await client.$queryRaw(
          Prisma.sql`SELECT "id" FROM "business_blueprints" WHERE "business_id" = ${businessId} FOR UPDATE`,
        );
      }
      const bp = await client.businessBlueprint.findUnique({
        where: { businessId },
        select: { aiPreferences: true },
      });
      const prefs = asPrefsRecord(bp?.aiPreferences);
      prefs[knownRule.id] = enabled;

      if (bp) {
        await client.businessBlueprint.update({
          where: { businessId },
          data: { aiPreferences: prefs as Prisma.InputJsonValue },
          select: { id: true },
        });
      } else {
        await client.businessBlueprint.upsert({
          where: { businessId },
          create: {
            businessId,
            aiPreferences: prefs as Prisma.InputJsonValue,
          },
          update: {
            aiPreferences: prefs as Prisma.InputJsonValue,
          },
          select: { id: true },
        });
      }
    };

    if (typeof this.prisma.client.$transaction === 'function') {
      await this.prisma.client.$transaction(async (tx) => {
        await write(tx as unknown as typeof this.prisma.client);
      });
    } else {
      await write(this.prisma.client);
    }

    return {
      success: true,
      rule: {
        id: knownRule.id,
        ruleType: knownRule.ruleType,
        enabled,
      },
    };
  }
}
