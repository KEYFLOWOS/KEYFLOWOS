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
import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import type { PrismaService } from '../../core/prisma/prisma.service';
import { registerKeyToolSightPort } from '../../core/ports/ai-governance-and-messaging.port';
import { resolveKeyToolSight, type KeyToolSight } from './key-tool-sight';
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
  } catch (__nfErr) { __kfNfLogger.warn(`[memberless-handoff] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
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

/** Prompt rule for a memberless FlowOrchestratorService turn when the business's tool sight refuses hand-off. */
export function memberlessHandoffPromptRule(contactRoute: BusinessContactRoute | null | undefined): string {
  const route = contactRouteText(contactRoute);
  const forAPerson = route
    ? `tell them to ${route}`
    : "tell them you can't pass the conversation on from here and suggest another of the business's channels";
  return `\n\nCUSTOMER HAND-OFF RULE:\nNo one on the team is notified from this conversation. Never say that the team, a person or anyone will get back to, call, contact or follow up with the customer. When the customer needs a person, ${forAPerson}.`;
}

// ------------------------------------------------------------------------------------------- follow-up promises
//
// A backstop: prompt rule 8 tells the model no one is notified and gives it the route. Recorded residuals of
// KEY-TOOL-DOMAIN-HIDE (review KTDH-correctness Part D and E3):
//   - English only: a promise in another language ("Te contactaremos pronto", "Nous vous rappellerons") is not
//     detected; Caribbean businesses will see Spanish.
//   - Honest sentences still removed: a third party's contact ("The courier will call you on arrival", "The driver
//     will text you"), a receipt or invoice email ("We will email you your receipt"), "call you in to the room",
//     "call you a taxi", and "I'll let you know: it's $20" (the information goes with the sentence).
//   - Promises still kept: "We'll give you a call/ring", "We'll drop you a line", "We will be in contact",
//     "Someone will be with you shortly", "A human will take over", "Expect to hear from us", "We'll call."
//   - Editing (fail-safe: a promise is never kept, but text beside one can go with it): a sentence with no end
//     punctuation before a promise ("Thanks 🙂 We'll call you back"), an inline "— Name" after one, a sentence ending
//     at a single capital ("Pick A. Then we'll call you back"), a lone "P.S." left when its promise is removed, and
//     a bullet marker that belongs to a promise sentence ("- We'll call you back. Prices vary." keeps "Prices vary."
//     without its "- "); only a whitespace indent is restored, and trailing spaces on an edited line are trimmed.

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
  String.raw`(?:contact(?:ing)?|call(?:ing)?|ring(?:ing)?|phon(?:e|ing)|text(?:ing)?|messag(?:e|ing)|e-?mail(?:ing)?|whatsapp(?:ing)?|reach(?:ing)?\s+out\s+to|get(?:ting)?\s+back\s+to|com(?:e|ing)\s+back\s+to|respond(?:ing)?\s+to|reply(?:ing)?\s+to|follow(?:ing)?(?:\s|-)?up\s+with|be\s+in\s+touch\s+with|get\s+in\s+touch\s+with|be\s+in\s+contact\s+with)\s+you\b` +
  String.raw`|(?:call|ring|phone|get|come|write|text|message)\s+(?:you\s+)?back\b` +
  String.raw`|give\s+you\s+a\s+(?:call|ring)\b|drop\s+you\s+a\s+line\b` +
  String.raw`|let\s+you\s+know\b|keep\s+you\s+(?:posted|updated|informed)\b`;
/** A follow-up with no object, which is only one when nothing but the customer could be its object. */
const BARE =
  String.raw`(?:respond|reply|revert|be\s+in\s+touch|get\s+in\s+touch|be\s+in\s+contact|(?:be\s+)?reach(?:ing)?\s+out|follow(?:\s|-)?up|call(?=\s*[.!?]|$))\b(?!\s+(?:to|with)\s+(?!you\b))`;
/** The customer's message or request, passed on: "your message", "this", "it". */
const THEIR_MESSAGE =
  String.raw`(?:(?:your|the)\s+(?:message|request|question|enquiry|inquiry|details|issue|case|complaint|query)|this|it)`;
/** An automated sender's noun, when it ends the noun phrase: "our app" is automated, "our app support team" is people. */
const AUTOMATED_NOUN =
  String.raw`(?:automated\s+|automatic\s+|booking\s+|reminder\s+)?(?:system|bot|app|reminder)\b` +
  String.raw`(?!\s+(?:support|team|staff|admin\w*|administrator|engineer|manager|developer|person|people|desk)s?\b)`;
/**
 * An automated sender's own clause is not a person following up ("Our system will email you"). Only its subject,
 * future, verb and "you" are set aside, so a person's promise later in the sentence is still read ("Our system will
 * send you a confirmation and our team will call you"); the word elsewhere excuses nothing ("The system admin will
 * call you").
 */
const AUTOMATED_SUBJECT = new RegExp(
  String.raw`\b(?:our|the|your|an?)\s+${AUTOMATED_NOUN}(?:['’]ll|\s+(?:will|shall|is\s+going\s+to))` +
    String.raw`(?:\s+(?:[a-z]+ly|soon|also|then))?(?:\s+be)?\s+[a-z]+(?:\s+(?:back|out))?(?:\s+(?:to\s+|with\s+)?you)?(?:\s+back)?\b`,
  'gi',
);
// S-4 (FU-KTDH-DETECTOR-RESIDUALS): bounded lookahead keeps matching linear on long tails.
const FROM_AUTOMATED = String.raw`[^.!?]{0,80}\bfrom\s+(?:our|the|an?)\s+${AUTOMATED_NOUN}`;

const FOLLOW_UP_PROMISES: readonly RegExp[] = [
  // "We'll contact you", "Our manager will call you", "Someone from the team is going to follow up", "We'll be reaching out".
  new RegExp(String.raw`\b${SUBJECT}${FUTURE}${ADVERB}(?:\s+be)?\s+(?:${TO_YOU}|${BARE})`, 'i'),
  // "Someone will be with you shortly", "A human will take over".
  new RegExp(String.raw`\b${SUBJECT}${FUTURE}${ADVERB}\s+(?:be\s+with\s+you|take\s+over)\b`, 'i'),
  // Any subject or name that will call, contact or message the customer: "The clinic will contact you", "Dr. Smith will call you back".
  new RegExp(String.raw`(?:['’]ll|\bwill|\bshall|\bgoing\s+to)${ADVERB}(?:\s+be)?\s+(?:${TO_YOU})`, 'i'),
  // Delegation: "I'll have someone call you", "I'll ask the team to contact you".
  new RegExp(String.raw`\b(?:i|we)(?:['’]ll|\s+will)\s+(?:have|get|ask)\s+(?=\S)[^.!?]{1,40}?\s+(?:to\s+)?(?:${TO_YOU})`, 'i'),
  // "You'll hear back from us", "You will get a call".
  /\byou(?:['’]ll|\s+will|\s+should|['’]re\s+going\s+to)\s+(?:hear\s+back|hear\s+from\s+(?:us|me|the\s+team|our\s+team|someone)|get\s+(?:a\s+)?(?:call|callback))\b/i,
  // "Expect a call from us", "Expect to hear from us".
  new RegExp(String.raw`\bexpect\s+(?:(?:a|an|our)\s+(?:call|callback|reply|response)|to\s+hear\s+(?:back\s+)?from\s+(?:us|me|the\s+team|our\s+team|someone))\b(?!${FROM_AUTOMATED})`, 'i'),
  // "I've passed your message to the team", "We have escalated this to our support staff", "We'll pass this on".
  new RegExp(String.raw`\b(?:i|we)(?:['’]ve|\s+have)\s+(?:passed|forwarded|escalated|handed|referred|flagged)\s+${THEIR_MESSAGE}\b[^.!?]{0,60}?\b(?:to|with|on)\b`, 'i'),
  new RegExp(String.raw`\b(?:i|we)(?:['’]ll|\s+will)${ADVERB}\s+(?:pass|forward|escalate|hand|refer|flag)\s+${THEIR_MESSAGE}\b[^.!?]{0,60}?\b(?:to|with|on)\b`, 'i'),
  // "I've let the team know", "I've notified the team".
  /\b(?:i|we)(?:['’]ve|\s+have)\s+(?:let\s+(?:the|our)\s+(?=\S)[a-z'’ -]{1,30}?\s+know|notified\s+(?:the|our))\b/i,
  // The passive: "Your request has been forwarded to our team", "The team has been notified".
  new RegExp(String.raw`\b${THEIR_MESSAGE}\s+(?:has|have|was)\s+been\s+(?:forwarded|passed(?:\s+on)?|escalated|handed\s+over|sent\s+to)\b`, 'i'),
  /\b(?:the|our)\s+(?:[a-z'’-]+\s+)?(?:team|staff|manager|owner)\s+(?:has|have)\s+been\s+(?:notified|informed|alerted)\b/i,
  // "We've received your message and will respond shortly".
  /\band\s+(?:will|['’]ll)\s+(?:respond|reply|get\s+back|be\s+in\s+touch|be\s+in\s+contact|follow(?:\s|-)?up|call|contact)\b/i,
  // FU-KTDH-DETECTOR-RESIDUALS: Spanish human follow-up promises (Caribbean businesses).
  /\b(?:te\s+(?:contactaremos|llamaremos|devolveremos\s+la\s+llamada|escribiremos|responderemos)|nos\s+pondremos\s+en\s+contacto|alguien\s+(?:de\s+(?:nuestro|el)\s+equipo\s+)?te\s+(?:llamar[aá]|contactar[aá]|responder[aá]|escribir[aá])|hemos\s+(?:pasado|enviado|escalado)\s+(?:tu|su)\s+(?:mensaje|consulta|solicitud))(?=$|[\s.,!?;:])/i,
  // FU-KTDH-DETECTOR-RESIDUALS: French human follow-up promises.
  /\b(?:nous\s+vous\s+(?:rappellerons|contacterons|recontacterons|r[eé]pondrons)|quelqu['’]un\s+(?:de\s+notre\s+[eé]quipe\s+)?vous\s+(?:contactera|rappellera|recontactera|r[eé]pondra)|on\s+vous\s+(?:rappelle|recontacte|contacte))(?=$|[\s.,!?;:])/i,
];

/** Whether one sentence promises that a person will follow up. */
export function promisesHumanFollowUp(sentence: string | null | undefined): boolean {
  if (typeof sentence !== 'string') return false;
  const personal = sentence.replace(AUTOMATED_SUBJECT, ' ');
  return FOLLOW_UP_PROMISES.some((p) => p.test(personal));
}

/** Abbreviations a sentence does not end at: "approx. 3 p.m.", "e.g. by Friday", "Dr. Smith", "U.S.". */
const ABBREVIATION_BEFORE = /(?:\b(?:approx|a\.m|p\.m|e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof|No)|(?:^|[\s(.])[A-Z])\.$/;
/** Titles a name follows: never a sentence end. */
const TITLE_BEFORE = /\b(?:Dr|Mr|Mrs|Ms|Prof)\.$/;
/** How a reply's next sentence starts after an abbreviation that ended one ("…12 Main St. We'll call you back."). */
const SENTENCE_STARTER = /^\s+(?:We|We['’](?:ll|ve|re|d)|I|I['’](?:ll|ve|m|d)|Our|Sorry|Thanks|Thank|Someone|Please|You|You['’](?:ll|re))\b/;

/**
 * One line as sentences, joined back byte for byte. A sentence ends at `.`, `!` or `?` followed by whitespace, but
 * never before a lower-case letter or a digit ("On Jan. 5 we'll …", "No. 12"), and not after an abbreviation unless
 * the next word starts a reply's sentence (never after a title, which a name follows).
 */
function sentencesOf(line: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if ((ch !== '.' && ch !== '!' && ch !== '?') || !/\s/.test(line[i + 1] ?? '')) continue;
    const rest = line.slice(i + 1);
    if (/^\s+[\p{Ll}\d]/u.test(rest)) continue;
    const head = line.slice(start, i + 1);
    if (ch === '.' && ABBREVIATION_BEFORE.test(head) && (TITLE_BEFORE.test(head) || !SENTENCE_STARTER.test(rest))) continue;
    pieces.push(line.slice(start, i + 1));
    start = i + 1;
  }
  if (start < line.length) pieces.push(line.slice(start));
  return pieces;
}

/**
 * A reply with no follow-up promise. The edit works line by line and keeps the layout: only the sentences that
 * promise a follow-up are removed, inside their own line; a line left empty is dropped (with the blank line that
 * would double up); no line is joined to another and no punctuation is added. The contact route is the reply's last
 * paragraph, after any sign-off, never inside the text; a reply that was nothing but promises is the route alone. A
 * reply that promises nothing is unchanged.
 */
export function withoutFollowUpPromises(reply: string, route: BusinessContactRoute | null | undefined): string {
  if (typeof reply !== 'string') return noHandoffReply(route);
  const eol = reply.includes('\r\n') ? '\r\n' : '\n';
  const lines = reply.split('\n');
  const edited = lines.map((line) => {
    const pieces = sentencesOf(line);
    if (!pieces.some((piece) => promisesHumanFollowUp(piece))) return line;
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    const cr = line.endsWith('\r') ? '\r' : '';
    const kept = pieces.filter((piece) => !promisesHumanFollowUp(piece)).join('').trim();
    return kept ? `${indent}${kept}${cr}` : null;
  });
  if (edited.every((line, i) => line === lines[i])) return reply;

  const out: string[] = [];
  for (let i = 0; i < edited.length; i++) {
    const line = edited[i];
    if (line !== null) {
      out.push(line);
      continue;
    }
    // A dropped line between two blank lines (or at the start, before one) leaves one blank line, not two.
    const before = out.length === 0 || out[out.length - 1].trim() === '';
    if (before && i + 1 < edited.length && edited[i + 1] !== null && edited[i + 1]!.trim() === '') i++;
  }
  const first = out.findIndex((line) => line.trim() !== '');
  const text = (first < 0 ? [] : out.slice(first)).join('\n').trimEnd();
  const next = inboundNoHandoffNextStep(route);
  return text ? `${text}${eol}${eol}${next}` : next;
}

registerKeyToolSightPort({
  resolveKeyToolSight,
  memberlessHandoffOffered,
  readBusinessContactRoute,
  withoutFollowUpPromises,
});
