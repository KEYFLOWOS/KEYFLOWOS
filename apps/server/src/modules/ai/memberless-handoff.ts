/**
 * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01 default; review KTDH-correctness F3, Part C): what a memberless,
 * customer-facing turn may promise about a human.
 *
 * The memberless hand-off is `helpdesk_create_ticket` (memberless-key-tools.ts). In v1 it belongs to a module v1
 * hides, so a business's tool sight (key-tool-sight.ts) refuses it unless the business sees helpdesk whole, and the
 * write is refused before anything a human could see is recorded. A surface that cannot hand off must not tell a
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

/** Whether this business's sight admits the hand-off. */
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

/** The contact route in words ("call X, email Y or visit Z"), or null when the business row holds none. */
export function contactRouteText(route: BusinessContactRoute | null | undefined): string | null {
  const parts = [
    route?.phone?.trim() ? `call ${route.phone.trim()}` : null,
    route?.email?.trim() ? `email ${route.email.trim()}` : null,
    route?.website?.trim() ? `visit ${route.website.trim()}` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}`;
}

/** What an inbound customer is told to do for a person, as a sentence the reply can end with. */
export function inboundNoHandoffNextStep(route: BusinessContactRoute | null | undefined): string {
  const text = contactRouteText(route);
  return text
    ? `For anything I can't help with here, please ${text}.`
    : "I can't pass this conversation on to a person from here, so for anything I can't help with, please reach us through another of our channels.";
}

/** The whole reply when nothing of the model's own reply is left. */
export function noHandoffReply(route: BusinessContactRoute | null | undefined): string {
  return `Thank you for your message. ${inboundNoHandoffNextStep(route)}`;
}

/** What the phone model is told to give a caller instead of a call-back (never "phone the business" on its call). */
export function phoneNoHandoffNextStep(route: BusinessContactRoute | null | undefined): string {
  const text = contactRouteText(route);
  return text
    ? `Tell the caller to ${text}.`
    : "Tell the caller that no one can be notified from this call, and suggest they try again later or use the business's other channels.";
}

// ------------------------------------------------------------------------------------------- follow-up promises

/** Who would make the follow-up: we, I, someone, or a person or role of the business ("our manager", "a member of the team"). */
const SUBJECT =
  String.raw`(?:we|i|someone|somebody|one of us|(?:the|our|a|an)\s+(?:[a-z'’-]+\s+){0,3}?` +
  String.raw`(?:team|staff|manager|owner|technician|agent|representative|rep|member|colleague|specialist|person|human|expert|engineer|advisor|adviser))` +
  String.raw`(?:\s+(?:from|of|on|at)\s+(?:the|our)\s+[a-z'’-]+)?`;
/** A future: will, shall, 'll, going to. */
const FUTURE = String.raw`(?:['’]ll|\s+will|\s+shall|\s+(?:is|are|am)\s+going\s+to|['’](?:re|m)\s+going\s+to)`;
/** An optional adverb between ("will promptly", "will soon", "will be sure to"). */
const ADVERB = String.raw`(?:\s+(?:[a-z]+ly|soon|also|then|personally|be\s+sure\s+to))?`;
/** A contact the customer would be waiting for. Not "see", "have", "send" or "email": scheduling and receipts. */
const CONTACT =
  String.raw`\s+(?:contact|call|ring|phone|reach|respond|reply|get\s+back|follow(?:\s|-)?up|be\s+in\s+touch|get\s+in\s+touch|pass|forward|escalate|hand)\b`;

const FOLLOW_UP_PROMISES: readonly RegExp[] = [
  // "We'll contact you", "Our manager will call you", "Someone from the team is going to follow up".
  new RegExp(String.raw`\b${SUBJECT}${FUTURE}${ADVERB}${CONTACT}`, 'i'),
  // "You'll hear back from us", "You will get a call".
  /\byou(?:['’]ll|\s+will|\s+should|['’]re\s+going\s+to)\s+(?:hear\s+(?:back|from)|get\s+(?:a\s+)?(?:call|reply|response|callback))\b/i,
  // "Expect a call from us".
  /\bexpect\s+(?:a|an|our)\s+(?:call|reply|response|callback)\b/i,
  // "I've passed your message to the team", "We have escalated this to our support staff", "I've notified the team".
  /\b(?:i|we)(?:['’]ve|\s+have)\s+(?:(?:passed|forwarded|escalated|handed|referred|flagged)\b[^.!?]{0,80}?\b(?:to|with)\s+(?:the|our|a|an|someone|somebody)\b|notified\s+(?:the|our)\b)/i,
  // "We've received your message and will respond shortly".
  /\band\s+(?:will|['’]ll)\s+(?:respond|reply|get\s+back|be\s+in\s+touch|follow(?:\s|-)?up|call|contact)\b/i,
];

/** Whether one sentence promises that a person will follow up. */
export function promisesHumanFollowUp(sentence: string | null | undefined): boolean {
  return typeof sentence === 'string' && FOLLOW_UP_PROMISES.some((p) => p.test(sentence));
}

/**
 * A reply with no follow-up promise: each sentence that promises one is removed, the rest is kept as written and
 * the contact route is appended. A reply that promises nothing is returned unchanged.
 */
export function withoutFollowUpPromises(reply: string, route: BusinessContactRoute | null | undefined): string {
  // Split after sentence punctuation followed by whitespace, and before a line break; joining the pieces gives the
  // reply back byte for byte.
  const pieces = reply.split(/(?<=[.!?])(?=\s)|(?=\n)/);
  if (!pieces.some((piece) => promisesHumanFollowUp(piece))) return reply;
  const kept = pieces.filter((piece) => !promisesHumanFollowUp(piece)).join('').trim();
  return kept ? `${kept} ${inboundNoHandoffNextStep(route)}` : noHandoffReply(route);
}
