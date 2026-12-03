/**
 * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01 default; review KTDH-correctness F3): what a memberless, customer-facing
 * turn may promise about a human.
 *
 * The memberless hand-off is `helpdesk_create_ticket` (memberless-key-tools.ts). In v1 it belongs to a module v1
 * hides, so a business's tool sight (key-tool-sight.ts) refuses it unless the business sees helpdesk whole, and the
 * write is refused before anything a human could see is recorded. A surface whose sight refuses it must not tell a
 * customer or caller that someone will follow up: it gives the business's own contact route instead (the R&D
 * record's default for OQ-RND-I-01). The inbound conversation (ConversationalAIService) and the phone receptionist
 * (PhoneVoiceService) build their tool mentions, instructions and replies from these.
 */
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { KeyToolSight } from './key-tool-sight';
import { MEMBERLESS_KEY_TOOL_NAMES } from './memberless-key-tools';

/** The tool a turn with no member uses to put the conversation before a human. */
export const MEMBERLESS_HANDOFF_TOOL = 'helpdesk_create_ticket';

/** How a customer reaches the business itself: the business row's own phone, email and website. */
export interface BusinessContactRoute {
  phone?: string | null;
  email?: string | null;
  website?: string | null;
}

/** Whether this business's sight admits the hand-off, so a human will see what it records. */
export function memberlessHandoffOffered(sight: Pick<KeyToolSight, 'offered'>): boolean {
  return sight.offered(MEMBERLESS_HANDOFF_TOOL);
}

/** The memberless allowlist as this business's sight offers it: never a tool the sight refuses. */
export function memberlessKeyToolNamesFor(sight: Pick<KeyToolSight, 'offered'>): string[] {
  return MEMBERLESS_KEY_TOOL_NAMES.filter((name) => sight.offered(name));
}

/** Reads the business's contact route. Best-effort: a failed read gives no route, never a thrown turn. */
export async function readBusinessContactRoute(
  prisma: Pick<PrismaService, 'client'> | null | undefined,
  businessId: string,
): Promise<BusinessContactRoute> {
  try {
    const row = await prisma?.client.business.findUnique({
      where: { id: businessId },
      select: { phone: true, email: true, website: true },
    });
    return { phone: row?.phone ?? null, email: row?.email ?? null, website: row?.website ?? null };
  } catch {
    return {};
  }
}

/** The contact route in words, for a prompt and a reply. */
export function contactRouteText(route: BusinessContactRoute): string {
  const parts = [
    route.phone?.trim() ? `call ${route.phone.trim()}` : null,
    route.email?.trim() ? `email ${route.email.trim()}` : null,
    route.website?.trim() ? `visit ${route.website.trim()}` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return "contact the business directly through its usual phone or email";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}`;
}

/** What a customer is told when no hand-off is possible and the model's own reply promised one (or failed). */
export function noHandoffReply(route: BusinessContactRoute): string {
  return `Thank you for your message. For anything I can't help with here, please ${contactRouteText(route)}.`;
}

/** A follow-up a human would have to make, in a reply. */
const FOLLOW_UP_PROMISE =
  /get back to you|respond (?:to you )?shortly|call (?:you|them) back|follow(?:\s|-)?up with|be in touch|will (?:contact|reach out to|reply to|respond to) you|(?:someone|a person|a human|the team|our team|a (?:team )?member|staff) will/i;

/** Whether `text` promises that a person will follow up. */
export function promisesHumanFollowUp(text: string | null | undefined): boolean {
  return typeof text === 'string' && FOLLOW_UP_PROMISE.test(text);
}
