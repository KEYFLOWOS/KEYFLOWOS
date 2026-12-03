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
//
// A backstop: prompt rule 8 tells the model no one is notified and gives it the route. English only: a promise in
// another language ("Te contactaremos pronto", "Nous vous rappellerons") is not detected (a recorded residual of
// KEY-TOOL-DOMAIN-HIDE; Caribbean businesses will see Spanish).

/** Who would make the follow-up: we, I, someone, or a person or role of the business ("our manager", "a member of the team"). */
const SUBJECT =
  String.raw`(?:we|i|someone|somebody|one of us|(?:the|our|a|an)\s+(?:[a-z'’-]+\s+){0,3}?` +
  String.raw`(?:team|staff|manager|owner|technician|agent|representative|rep|member|colleague|specialist|person|human|expert|engineer|advisor|adviser|receptionist|clinic|office|shop|store|salon|spa))` +
  String.raw`(?:\s+(?:from|of|on|at)\s+(?:the|our)\s+[a-z'’-]+)?`;
/** A future: will, shall, 'll, going to; and the progressive "will be". */
const FUTURE = String.raw`(?:['’]ll|\s+will|\s+shall|\s+(?:is|are|am)\s+going\s+to|['’](?:re|m)\s+going\s+to)`;
/** An optional adverb between ("will promptly", "will soon", "will be sure to"). */
const ADVERB = String.raw`(?:\s+(?:[a-z]+ly|soon|also|then|personally|be\s+sure\s+to))?`;
/** A contact verb whose object is the customer: "call you", "call you back", "get back to you". */
const TO_YOU =
  String.raw`(?:contact(?:ing)?|call(?:ing)?|ring(?:ing)?|phon(?:e|ing)|text(?:ing)?|messag(?:e|ing)|e-?mail(?:ing)?|whatsapp(?:ing)?|reach(?:ing)?\s+out\s+to|get(?:ting)?\s+back\s+to|com(?:e|ing)\s+back\s+to|respond(?:ing)?\s+to|reply(?:ing)?\s+to|follow(?:ing)?(?:\s|-)?up\s+with|be\s+in\s+touch\s+with|get\s+in\s+touch\s+with)\s+you\b` +
  String.raw`|(?:call|ring|phone|get|come|write|text|message)\s+(?:you\s+)?back\b` +
  String.raw`|let\s+you\s+know\b|keep\s+you\s+(?:posted|updated|informed)\b`;
/** A follow-up with no object, which is only one when nothing but the customer could be its object. */
const BARE =
  String.raw`(?:respond|reply|revert|be\s+in\s+touch|get\s+in\s+touch|(?:be\s+)?reach(?:ing)?\s+out|follow(?:\s|-)?up)\b(?!\s+(?:to|with)\s+(?!you\b))`;
/** The customer's message or request, passed on: "your message", "this", "it". */
const THEIR_MESSAGE =
  String.raw`(?:(?:your|the)\s+(?:message|request|question|enquiry|inquiry|details|issue|case|complaint|query)|this|it)`;
/** An automated sender is not a person following up. */
const AUTOMATED = /\b(?:automated|automatic(?:ally)?|system|bot|app)\b/i;

const FOLLOW_UP_PROMISES: readonly RegExp[] = [
  // "We'll contact you", "Our manager will call you", "Someone from the team is going to follow up", "We'll be reaching out".
  new RegExp(String.raw`\b${SUBJECT}${FUTURE}${ADVERB}(?:\s+be)?\s+(?:${TO_YOU}|${BARE})`, 'i'),
  // Any subject or name that will call, contact or message the customer: "The clinic will contact you", "Dr. Smith will call you back".
  new RegExp(String.raw`(?:['’]ll|\bwill|\bshall|\bgoing\s+to)${ADVERB}(?:\s+be)?\s+(?:${TO_YOU})`, 'i'),
  // Delegation: "I'll have someone call you", "I'll ask the team to contact you".
  new RegExp(String.raw`\b(?:i|we)(?:['’]ll|\s+will)\s+(?:have|get|ask)\s+[^.!?]{1,40}?\s+(?:to\s+)?(?:${TO_YOU})`, 'i'),
  // "You'll hear back from us", "You will get a call".
  /\byou(?:['’]ll|\s+will|\s+should|['’]re\s+going\s+to)\s+(?:hear\s+back|hear\s+from\s+(?:us|me|the\s+team|our\s+team|someone)|get\s+(?:a\s+)?(?:call|callback))\b/i,
  // "Expect a call from us".
  /\bexpect\s+(?:a|an|our)\s+(?:call|callback|reply|response)\b/i,
  // "I've passed your message to the team", "We have escalated this to our support staff", "We'll pass this on".
  new RegExp(String.raw`\b(?:i|we)(?:['’]ve|\s+have)\s+(?:passed|forwarded|escalated|handed|referred|flagged)\s+${THEIR_MESSAGE}\b[^.!?]{0,60}?\b(?:to|with|on)\b`, 'i'),
  new RegExp(String.raw`\b(?:i|we)(?:['’]ll|\s+will)${ADVERB}\s+(?:pass|forward|escalate|hand|refer|flag)\s+${THEIR_MESSAGE}\b[^.!?]{0,60}?\b(?:to|with|on)\b`, 'i'),
  // "I've let the team know", "I've notified the team".
  /\b(?:i|we)(?:['’]ve|\s+have)\s+(?:let\s+(?:the|our)\s+[a-z'’ -]{1,30}?\s+know|notified\s+(?:the|our))\b/i,
  // The passive: "Your request has been forwarded to our team", "The team has been notified".
  new RegExp(String.raw`\b${THEIR_MESSAGE}\s+(?:has|have|was)\s+been\s+(?:forwarded|passed(?:\s+on)?|escalated|handed\s+over|sent\s+to)\b`, 'i'),
  /\b(?:the|our)\s+(?:[a-z'’-]+\s+)?(?:team|staff|manager|owner)\s+(?:has|have)\s+been\s+(?:notified|informed|alerted)\b/i,
  // "We've received your message and will respond shortly".
  /\band\s+(?:will|['’]ll)\s+(?:respond|reply|get\s+back|be\s+in\s+touch|follow(?:\s|-)?up|call|contact)\b/i,
];

/** Whether one sentence promises that a person will follow up. */
export function promisesHumanFollowUp(sentence: string | null | undefined): boolean {
  if (typeof sentence !== 'string' || AUTOMATED.test(sentence)) return false;
  return FOLLOW_UP_PROMISES.some((p) => p.test(sentence));
}

/** Abbreviations a sentence does not end at: "approx. 3 p.m.", "e.g. by Friday", "Dr. Smith", "No. 5". */
const ABBREVIATION_BEFORE = /(?:\b(?:approx|a\.m|p\.m|e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof)|(?:^|[\s(])[A-Z])\.$/;

/**
 * The reply as sentences, joined back byte for byte: a break after `.`, `!` or `?` followed by whitespace (not
 * after an abbreviation, nor after "No." before a number), and before each line break.
 */
function sentencesOf(reply: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (let i = 0; i < reply.length; i++) {
    const ch = reply[i];
    let breakAt = -1;
    if (ch === '\n' && i > start) breakAt = i;
    else if ((ch === '.' || ch === '!' || ch === '?') && /\s/.test(reply[i + 1] ?? '') && reply[i + 1] !== '\n') {
      const head = reply.slice(start, i + 1);
      const abbreviated = ABBREVIATION_BEFORE.test(head) || (/\bNo\.$/.test(head) && /^\s+\d/.test(reply.slice(i + 1)));
      if (!abbreviated) breakAt = i + 1;
    }
    if (breakAt > start) {
      pieces.push(reply.slice(start, breakAt));
      start = breakAt;
    }
  }
  if (start < reply.length) pieces.push(reply.slice(start));
  return pieces;
}

/** A closing line: "Best,", "Sunny Spa Team", "— Sales Key". Short, and not a sentence. */
const SIGN_OFF_LINE = /^\s*(?:[—–-]\s*)?[^\n.!?]{1,40}$/;
/** A dash sign-off at the end of the last line: "… — Sales Key". */
const INLINE_SIGN_OFF = /\s+[—–]\s*[^\n.!?—–]{1,40}$/;

/** Splits kept text into its body and a trailing sign-off (separator included), if it has one. */
function bodyAndSignOff(text: string): { body: string; signOff: string } {
  const lines = text.split('\n');
  let k = lines.length;
  while (k > 1 && (lines[k - 1].trim() === '' || SIGN_OFF_LINE.test(lines[k - 1]))) k--;
  // A sign-off block follows a line break and leaves a body; blank lines alone are not one.
  if (k < lines.length && k > 0 && lines.slice(k).some((l) => l.trim() !== '')) {
    const body = lines.slice(0, k).join('\n');
    return { body: body.trimEnd(), signOff: text.slice(body.trimEnd().length) };
  }
  const inline = INLINE_SIGN_OFF.exec(text);
  if (inline) return { body: text.slice(0, inline.index), signOff: text.slice(inline.index) };
  return { body: text, signOff: '' };
}

/**
 * A reply with no follow-up promise: each sentence that promises one is removed, the rest is kept as written, and
 * the contact route is added as its own sentence before any sign-off. A reply that promises nothing is unchanged.
 */
export function withoutFollowUpPromises(reply: string, route: BusinessContactRoute | null | undefined): string {
  const pieces = sentencesOf(reply);
  if (!pieces.some((piece) => promisesHumanFollowUp(piece))) return reply;
  const kept: string[] = [];
  let dropped = false;
  for (const piece of pieces) {
    if (promisesHumanFollowUp(piece)) {
      dropped = true;
      continue;
    }
    // Never keep a fragment that starts mid-sentence after a removed promise.
    if (dropped && /^[ \t]*[a-z]/.test(piece)) continue;
    dropped = false;
    kept.push(piece);
  }
  const { body, signOff } = bodyAndSignOff(kept.join('').trim());
  const text = body.trim();
  const next = inboundNoHandoffNextStep(route);
  const sentence = !text ? `Thank you for your message. ${next}` : /[.!?]$/.test(text) ? `${text} ${next}` : `${text}. ${next}`;
  return `${sentence}${signOff}`;
}
