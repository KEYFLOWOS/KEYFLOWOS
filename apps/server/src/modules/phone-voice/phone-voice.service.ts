import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocketServer, WebSocket, RawData } from 'ws';
import { createHmac, randomBytes } from 'crypto';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { RealtimeBridgeService, RealtimeToolDef } from './realtime-bridge.service';
import { FlowOrchestratorService } from '../ai/flow-orchestrator.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { timingSafeStringEqual } from '../../core/security/timing-safe-equal';
import { tenantBindingOf, type ExecutionSurface } from '../key-autonomy/action-boundary/control-clearance';
import { isKeyToolSightFresh, type KeyToolSight } from '../ai/key-tool-sight';
import {
  MEMBERLESS_HANDOFF_TOOL,
  memberlessHandoffOffered,
  phoneNoHandoffNextStep,
  readBusinessContactRoute,
} from '../ai/memberless-handoff';
import { isBoundaryCapability } from '../key-autonomy/action-boundary/action-envelope';

const STREAM_PATH = '/api/v1/cortex/phone/stream';

// ------------------------------------------------- the stream's tenant token
//
// V1-14 (CF-47). The media stream used to bind its tenant from
// `?businessId=` on an unauthenticated WebSocket upgrade, so anyone who could
// reach the API host could open a receptionist session for any tenant: read
// its blueprint into the prompt, query its calendar, write bookings into it
// and overwrite its call transcripts by call sid.
//
// The tenant now travels in a short-lived HMAC token that only the inbound
// webhook mints, after it has verified Twilio's signature (or under the
// explicit, logged PHONE_VOICE_ALLOW_UNVERIFIED=1 dev bypass). The webhook
// hands it to the stream as a <Parameter> of the <Stream> noun: Twilio does
// not forward a query string on the stream URL, and custom parameters arrive
// in the `start` frame as start.customParameters. The stream binds the tenant
// from the token and nothing else, before any tenant row is read or any
// realtime session is opened.

/** The <Parameter> name the token travels under. */
export const PHONE_STREAM_TOKEN_PARAM = 'tenantToken';
/** Twilio connects the stream as soon as it reads the TwiML; five minutes is generous. */
export const PHONE_STREAM_TOKEN_TTL_MS = 5 * 60_000;
/** A socket that has not presented a valid token by then is closed. */
export const PHONE_STREAM_AUTH_DEADLINE_MS = 10_000;

const TOKEN_VERSION = 'v1';
const TOKEN_CONTEXT = 'keyflow.phone-stream-tenant.v1';
const TOKEN_MAX_LENGTH = 2048;
/** WebSocket close code 1008: policy violation. */
const CLOSE_NOT_AUTHORIZED = 1008;

/**
 * Last-resort key for a process with neither secret configured, which can only
 * be the dev bypass: production cannot answer an inbound call without
 * TWILIO_AUTH_TOKEN. It is never written anywhere, so a token signed with it
 * verifies only in the process that minted it. That fails closed (a stream
 * that lands on another instance is refused), never open.
 */
const PROCESS_LOCAL_SECRET = randomBytes(32).toString('hex');

/**
 * PHONE_STREAM_TOKEN_SECRET when set; otherwise TWILIO_AUTH_TOKEN, which
 * every deployment that can answer a call already has. Read per call, so a
 * rotation takes effect without a restart. The HMAC input is prefixed with
 * TOKEN_CONTEXT, so a value computed here is never a valid Twilio signature
 * (HMAC-SHA1 over the request URL) or the reverse.
 */
function phoneStreamSecret(): string {
  return process.env.PHONE_STREAM_TOKEN_SECRET || process.env.TWILIO_AUTH_TOKEN || PROCESS_LOCAL_SECRET;
}

function signPhoneStreamPayload(payload: string): string {
  return createHmac('sha256', phoneStreamSecret()).update(`${TOKEN_CONTEXT}.${payload}`).digest('base64url');
}

/**
 * Mint the token the inbound webhook hands to the stream. `callSid`, when the
 * webhook has one (Twilio always sends CallSid), binds the token to that call,
 * so it cannot open a stream for any other.
 */
export function mintPhoneStreamToken(
  businessId: string,
  opts: { callSid?: string | null; callerNumber?: string | null; now?: number } = {},
): string {
  if (typeof businessId !== 'string' || businessId.length === 0) {
    throw new Error('A phone stream token needs a businessId');
  }
  const claims: { b: string; exp: number; c?: string; f?: string } = {
    b: businessId,
    exp: (opts.now ?? Date.now()) + PHONE_STREAM_TOKEN_TTL_MS,
  };
  if (typeof opts.callSid === 'string' && opts.callSid.length > 0) claims.c = opts.callSid;
  if (typeof opts.callerNumber === 'string' && opts.callerNumber.trim().length > 0) {
    claims.f = opts.callerNumber.trim();
  }
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return `${TOKEN_VERSION}.${payload}.${signPhoneStreamPayload(payload)}`;
}

/**
 * The tenant a token proves, or null. Null for anything that is not a token
 * this server signed under the current secret, that has expired, or that was
 * bound to a different call than `callSid`.
 */
export function verifyPhoneStreamClaims(
  token: unknown,
  opts: { callSid?: string | null; now?: number } = {},
): { businessId: string; callSid: string | null; callerNumber: string | null } | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > TOKEN_MAX_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [version, payload, signature] = parts;
  if (version !== TOKEN_VERSION || !payload || !signature) return null;
  if (!timingSafeStringEqual(signature, signPhoneStreamPayload(payload))) return null;

  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (__nfErr) { logNonFatalError('phone-voice.service', __nfErr);
    return null;
  }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) return null;
  const { b, exp, c, f } = claims as Record<string, unknown>;
  if (typeof b !== 'string' || b.length === 0) return null;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= (opts.now ?? Date.now())) return null;
  if (c !== undefined && (typeof c !== 'string' || c !== opts.callSid)) return null;
  if (f !== undefined && typeof f !== 'string') return null;
  return {
    businessId: b,
    callSid: typeof c === 'string' ? c : null,
    callerNumber: typeof f === 'string' && f.length > 0 ? f : null,
  };
}

export function verifyPhoneStreamToken(
  token: unknown,
  opts: { callSid?: string | null; now?: number } = {},
): { businessId: string; callSid: string | null } | null {
  const claims = verifyPhoneStreamClaims(token, opts);
  return claims ? { businessId: claims.businessId, callSid: claims.callSid } : null;
}

// ------------------------------------------------------- the tool surface

/** What the action boundary calls this entry point (KF-EXEC-ACTION-001, E4). */
const PHONE_SURFACE: ExecutionSurface = 'PHONE_STREAM';

/**
 * Receptionist tools that write and are NOT behind the action boundary.
 * helpdesk_create_ticket is: the boundary refuses it for this surface itself.
 * bookings_create_booking is not, so nothing downstream would refuse it. While
 * the boundary classifies PHONE_STREAM as an untrusted-tenant surface, these
 * are refused here, before the executor, and the model is told nothing was
 * done. (The signed token proves the tenant to this service; whether that is
 * enough to trust the surface is the boundary's call, in control-clearance.)
 */
const PHONE_WRITES_OUTSIDE_THE_BOUNDARY: ReadonlySet<string> = new Set(['bookings_create_booking']);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function phoneDigits(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : '';
}

export interface VoiceCallerVerificationResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly contactName?: string;
  readonly contactPhone?: string;
  readonly contactEmail?: string;
}

/**
 * FU-ATLAS-VOICE-BOOKING-UNVERIFIED (Workforce Atlas U2):
 * Fail-closed two-identifier caller verification for phone bookings.
 *
 * A receptionist booking requires:
 *   1. Explicit verification confirmation (`callerVerified === true`),
 *   2. Identifier 1: caller's full name (`contactName`, >= 2 trimmed chars),
 *   3. Identifier 2: valid phone number (`contactPhone`, >= 7 digits) OR
 *      valid email address (`contactEmail`),
 *   4. Caller-ID binding: when the Twilio-signed stream token carries the
 *      caller's phone number (`ctx.callerNumber`, >= 7 digits) and a
 *      `contactPhone` is supplied, the last 7 digits must match so a caller
 *      cannot book under another customer's phone number.
 */
export function verifyVoiceBookingCaller(
  args: Record<string, unknown>,
  ctx: Pick<Partial<CallContext>, 'callerNumber'> = {},
): VoiceCallerVerificationResult {
  if (args.callerVerified !== true) {
    return {
      ok: false,
      reason: 'Caller identity has not been confirmed with two identifiers. Nothing was done.',
    };
  }

  const contactName = typeof args.contactName === 'string' ? args.contactName.trim() : '';
  if (contactName.length < 2) {
    return {
      ok: false,
      reason: 'Caller full name is required as the first verification identifier. Nothing was done.',
    };
  }

  const rawPhone = typeof args.contactPhone === 'string' ? args.contactPhone.trim() : '';
  const suppliedPhoneDigits = phoneDigits(rawPhone);
  const hasValidPhone = suppliedPhoneDigits.length >= 7;

  const rawEmail = typeof args.contactEmail === 'string' ? args.contactEmail.trim() : '';
  const hasValidEmail = rawEmail.length > 0 && EMAIL_PATTERN.test(rawEmail);

  if (!hasValidPhone && !hasValidEmail) {
    return {
      ok: false,
      reason: 'A second verified identifier (valid phone number or email address) is required before booking. Nothing was done.',
    };
  }

  const attestedDigits = phoneDigits(ctx.callerNumber);
  if (attestedDigits.length >= 7 && hasValidPhone) {
    if (suppliedPhoneDigits.slice(-7) !== attestedDigits.slice(-7)) {
      return {
        ok: false,
        reason: 'Supplied phone number does not match the caller ID on this call. Verify the caller before booking. Nothing was done.',
      };
    }
  }

  return {
    ok: true,
    contactName,
    ...(hasValidPhone ? { contactPhone: rawPhone } : {}),
    ...(hasValidEmail ? { contactEmail: rawEmail } : {}),
  };
}

export const RECEPTIONIST_TOOLS: RealtimeToolDef[] = [
  {
    name: 'calendar_check_conflicts',
    description: 'Check whether a requested appointment time conflicts with the business calendar.',
    parameters: {
      type: 'object',
      properties: {
        start: { type: 'string', description: 'Requested start (ISO)' },
        end: { type: 'string', description: 'Requested end (ISO)' },
      },
      required: ['start', 'end'],
    },
  },
  {
    name: 'bookings_create_booking',
    description: 'Book an appointment for the caller ONLY after verifying two caller identifiers (full name plus phone number or email).',
    parameters: {
      type: 'object',
      properties: {
        contactName: { type: 'string', description: 'Verified caller full name' },
        contactPhone: { type: 'string', description: 'Verified caller phone number (matching caller ID when available)' },
        contactEmail: { type: 'string', description: 'Verified caller email address (optional second identifier)' },
        callerVerified: { type: 'boolean', description: 'Must be true only after verbally confirming two identifiers with the caller' },
        start: { type: 'string', description: 'Start time (ISO)' },
        notes: { type: 'string', description: 'Reason for the visit' },
      },
      required: ['contactName', 'contactPhone', 'start', 'callerVerified'],
    },
  },
  {
    name: 'helpdesk_create_ticket',
    description: 'Take a message / open a support ticket for the caller.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short summary of the issue' },
        description: { type: 'string', description: 'Details from the caller' },
      },
      required: ['title'],
    },
  },
];

interface CallContext {
  streamSid: string;
  callSid: string;
  businessId: string;
  /** Twilio-attested caller phone number (from signed stream token when present). */
  callerNumber?: string;
  send: (base64Mulaw: string) => void;
  close: () => void;
  transcript: Array<{ role: 'user' | 'assistant'; text: string }>;
  /** KEY-TOOL-DOMAIN-HIDE: the business's tool sight, resolved once for the call and carried into dispatch. */
  toolSight?: KeyToolSight;
  /**
   * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01): set when this call cannot hand off (the sight or the boundary refuses
   * the hand-off). Nothing a human will see is recorded from this call, so the model is told this sentence (the
   * business's own contact route, or that no one can be notified) instead of promising a call-back.
   */
  noHandoffNext?: string;
}

/** What one call's realtime session is opened with, and what the call context carries for dispatch. */
interface ReceptionistSession {
  instructions: string;
  tools: RealtimeToolDef[];
  ctx: Pick<CallContext, 'toolSight' | 'noHandoffNext'>;
}

/**
 * Twilio Media Streams (plain WebSocket) ↔ OpenAI Realtime bridge.
 * socket.io can't speak Twilio's protocol, so this attaches a raw `ws`
 * upgrade handler to the underlying HTTP server for one exact path.
 */
@Injectable()
export class PhoneVoiceService implements OnModuleInit {
  private readonly logger = new Logger(PhoneVoiceService.name);
  private wss: WebSocketServer | null = null;
  /** How long an upgraded socket may stay open without a valid tenant token. */
  private streamAuthDeadlineMs = PHONE_STREAM_AUTH_DEADLINE_MS;

  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    private readonly bridge: RealtimeBridgeService,
    private readonly flow: FlowOrchestratorService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    const server = this.httpAdapterHost.httpAdapter.getHttpServer();
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const pathname = new URL(req.url ?? '', 'http://localhost').pathname;
      if (pathname !== STREAM_PATH) return; // let other upgrade handlers (socket.io) run
      this.wss!.handleUpgrade(req, socket, head, (ws: WebSocket) => {
        void this.handleClient(ws, req);
      });
    });

    this.logger.log(`Phone voice bridge listening at ${STREAM_PATH}`);
  }

  /**
   * One Twilio media stream. The upgrade request is deliberately not read: the
   * tenant used to come from its `?businessId=` (V1-14, CF-47). It now comes
   * only from the signed token in the `start` frame, and until that token
   * verifies this socket has no tenant, reads no tenant row and has no
   * realtime session. A missing, bad, expired or other-call token, or no
   * `start` before the deadline, closes the socket with 1008.
   */
  private async handleClient(ws: WebSocket, _req: IncomingMessage) {
    const ctx: Partial<CallContext> = { transcript: [] };
    let binding: 'pending' | 'bound' | 'refused' = 'pending';

    const refuse = (reason: string) => {
      if (binding === 'refused') return;
      binding = 'refused';
      clearTimeout(deadline);
      this.logger.warn(`Phone stream refused before any session: ${reason}`);
      ws.close(CLOSE_NOT_AUTHORIZED, 'stream not authorized');
    };
    const deadline = setTimeout(() => {
      if (binding === 'pending') refuse('no valid tenant token was presented in time');
    }, this.streamAuthDeadlineMs);
    deadline.unref?.();

    ws.on('message', async (raw: RawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch (__nfErr) { logNonFatalError('phone-voice.service', __nfErr);
        return;
      }

      switch (msg.event) {
        case 'connected':
          this.logger.debug('Twilio stream connected (tenant not yet bound)');
          break;

        case 'start': {
          // One binding per socket. A second start must not rebind the tenant
          // or open a second realtime session.
          if (binding !== 'pending') {
            this.logger.warn(`Ignoring a repeated start frame on ${ctx.callSid ?? 'an unbound stream'}`);
            break;
          }
          const start = (msg.start && typeof msg.start === 'object' ? msg.start : {}) as Record<string, unknown>;
          const callSid = typeof start.callSid === 'string' ? start.callSid : '';
          const custom = (
            start.customParameters && typeof start.customParameters === 'object' ? start.customParameters : {}
          ) as Record<string, unknown>;
          const claims = callSid
            ? verifyPhoneStreamClaims(custom[PHONE_STREAM_TOKEN_PARAM], { callSid })
            : null;
          if (!claims) {
            refuse(`start frame for ${callSid || 'no call sid'} carried no valid tenant token`);
            return;
          }
          binding = 'bound';
          clearTimeout(deadline);

          const businessId = claims.businessId;
          ctx.businessId = businessId;
          ctx.streamSid = typeof start.streamSid === 'string' ? start.streamSid : '';
          ctx.callSid = callSid;
          if (claims.callerNumber) ctx.callerNumber = claims.callerNumber;
          this.logger.log(`Call started: ${callSid} (business ${businessId}, token-bound)`);

          const receptionist = await this.receptionistSession(businessId);
          Object.assign(ctx, receptionist.ctx);
          const session = await this.bridge.openSession({
            instructions: receptionist.instructions,
            tools: receptionist.tools,
            events: {
              onAudioDelta: (payload) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ event: 'media', streamSid: ctx.streamSid, media: { payload } }));
                }
              },
              onTranscript: (role, text) => {
                if (text.trim()) (ctx.transcript as CallContext['transcript']).push({ role, text });
              },
              onFunctionCall: async (name, _callId, argsJson) => {
                // Unparseable arguments must NOT become an empty object.
                //
                // This used to be `try { args = JSON.parse(argsJson) } catch (__nfErr) { logNonFatalError('phone-voice.service', __nfErr);}`
                // with args pre-set to `{}`, so a malformed tool call from the
                // model ran the tool anyway, with nothing in it — ON A LIVE
                // CUSTOMER CALL. bookings_create_booking with `{}` maps to a
                // booking with no contactName and no startTime;
                // helpdesk_create_ticket with `{}` opens a blank ticket. The
                // caller hears "done".
                //
                // `{ error }` is what this handler already returns for an
                // unknown tool, and the realtime session feeds it back to the
                // model — so the model can ask again or tell the caller it did
                // not catch that, which is the honest outcome.
                let args: Record<string, unknown>;
                try {
                  const parsed = JSON.parse(argsJson);
                  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    throw new Error('tool arguments were not a JSON object');
                  }
                  args = parsed as Record<string, unknown>;
                } catch (err) {
                  this.logger.warn(
                    `Refusing ${name} on ${ctx.callSid}: unparseable tool arguments — ` +
                      `${err instanceof Error ? err.message : String(err)}`,
                  );
                  return {
                    error: `Could not read the arguments for ${name}. Nothing was done. Please call it again with valid JSON.`,
                  };
                }
                return this.dispatchVoiceTool(businessId, name, args, ctx as CallContext);
              },
              onError: (message) => this.logger.warn(`Realtime error on ${ctx.callSid}: ${message}`),
              onClose: () => this.logger.debug(`Realtime session closed for ${ctx.callSid}`),
            },
          });

          if (!session) {
            this.logger.error(`Realtime session failed to open for ${ctx.callSid} — closing call stream`);
            ws.close();
            return;
          }
          ctx.send = session.sendAudio;
          ctx.close = session.close;
          break;
        }

        case 'media': {
          const payload = (msg.media as { payload?: string })?.payload;
          if (payload && ctx.send) ctx.send(payload);
          break;
        }

        case 'stop': {
          this.logger.log(`Call ended: ${ctx.callSid}`);
          ctx.close?.();
          await this.persistTranscript(ctx as CallContext);
          ws.close();
          break;
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(deadline);
      ctx.close?.();
      void this.persistTranscript(ctx as CallContext);
    });

    ws.on('error', () => {
      ctx.close?.();
    });
  }

  /**
   * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01; memberless-handoff.ts): the menu and the instructions are built from
   * the business's tool sight and from what the action boundary admits on this surface, so neither names a tool
   * that cannot run here. The hand-off is possible only when the sight admits helpdesk_create_ticket AND the
   * boundary admits it on PHONE_STREAM (it refuses every capability on an untrusted-tenant surface; on main too, so
   * main's "take a message as a support ticket" and "the team will call back" were already untrue). Without the
   * hand-off the receptionist takes no message as a ticket and promises no call-back; it gives the business's own
   * contact route, or with none says no one can be notified from this call.
   */
  private async receptionistSession(businessId: string): Promise<ReceptionistSession> {
    const toolSight = await this.flow.toolSightFor(businessId);
    const boundaryAdmitsHandoff = !(isBoundaryCapability(MEMBERLESS_HANDOFF_TOOL) && tenantBindingOf(PHONE_SURFACE) === 'untrusted');
    const handoff = memberlessHandoffOffered(toolSight) && boundaryAdmitsHandoff;
    const noHandoffNext = handoff ? undefined : phoneNoHandoffNextStep(await readBusinessContactRoute(this.prisma, businessId));
    return {
      instructions: await this.buildInstructions(businessId, noHandoffNext),
      tools: RECEPTIONIST_TOOLS.filter(
        (tool) => toolSight.offered(tool.name) && (tool.name !== MEMBERLESS_HANDOFF_TOOL || handoff),
      ),
      ctx: { toolSight, noHandoffNext },
    };
  }

  /**
   * FU-KTDH-PHONE-SIGHT-AGE: reuse a carried call sight only while it is within
   * `CARRIED_SIGHT_MAX_AGE_MS` and has not been invalidated; otherwise re-resolve
   * a fresh sight for `ctx.businessId` and update `ctx.toolSight`.
   */
  private async freshToolSight(ctx: CallContext): Promise<KeyToolSight | undefined> {
    if (ctx.toolSight && isKeyToolSightFresh(ctx.toolSight, ctx.businessId)) {
      return ctx.toolSight;
    }
    if (typeof this.flow?.toolSightFor !== 'function') {
      return undefined;
    }
    const refreshed = await this.flow.toolSightFor(ctx.businessId);
    ctx.toolSight = refreshed;
    return refreshed;
  }

  /** What the model is told to say when nothing was done: a call-back only when a hand-off is possible. */
  private static nothingDoneNext(ctx: Pick<CallContext, 'noHandoffNext'>, withHandoff: string): string {
    return ctx.noHandoffNext === undefined
      ? withHandoff
      : `Do not say the team will call back: no one is notified from this call. ${ctx.noHandoffNext}`;
  }

  private async buildInstructions(businessId: string, noHandoffNext?: string): Promise<string> {
    let businessName = 'the business';
    let extra = '';
    try {
      const bp = await this.prisma.client.businessBlueprint.findUnique({
        where: { businessId },
        select: { identity: true, operatingModel: true },
      });
      const identity = (bp?.identity ?? {}) as Record<string, unknown>;
      const operating = (bp?.operatingModel ?? {}) as Record<string, unknown>;
      if (typeof identity.name === 'string' && identity.name) businessName = identity.name;
      const bits = [identity.industry, operating.deliveryMode].filter(Boolean);
      if (bits.length) extra = ` They are in ${bits.join(', ')}.`;
    } catch (__nfErr) { logNonFatalError('phone-voice.service', __nfErr);
      // context is best-effort
    }

    return [
      `You are KEY, the friendly AI receptionist for ${businessName}.${extra}`,
      'You are on a live phone call: keep replies SHORT (1-2 sentences), natural, and warm — this is spoken conversation, not text.',
      ...(noHandoffNext === undefined
        ? [
            'Answer questions about the business, offer to book appointments (check conflicts first, then book), or take a detailed message as a support ticket.',
            'If you cannot help with something, say you will have the team call back.',
          ]
        : [
            'Answer questions about the business or offer to book appointments (check conflicts first, then book).',
            `If you cannot help with something, never say the team will call back: no one is notified from this call. ${noHandoffNext}`,
          ]),
      'Before booking any appointment, always verify two caller identifiers (full name plus phone number or email address) with the caller.',
      'Never make up business facts you do not know. Ask the caller to repeat if audio is unclear.',
    ].join(' ');
  }

  /**
   * The phone stream's tool gate: what the realtime session's onFunctionCall
   * reaches once the arguments parse. A write that is not behind the action
   * boundary is refused here while the boundary does not trust this surface's
   * tenant binding, and the model is told nothing was done, so it does not
   * tell the caller an appointment exists. Everything else goes to
   * executeVoiceTool unchanged.
   */
  private async dispatchVoiceTool(
    businessId: string,
    name: string,
    args: Record<string, unknown>,
    ctx: CallContext,
  ): Promise<unknown> {
    if (PHONE_WRITES_OUTSIDE_THE_BOUNDARY.has(name) && tenantBindingOf(PHONE_SURFACE) === 'untrusted') {
      this.logger.warn(
        `${name} refused on ${ctx.callSid}: ${PHONE_SURFACE} is an untrusted-tenant surface and this write ` +
          'is not behind the action boundary',
      );
      return {
        error: `An appointment could not be booked from this call. Nothing was done. ${PhoneVoiceService.nothingDoneNext(
          ctx,
          'Tell the caller the team will call them back to arrange a time.',
        )}`,
      };
    }
    return this.executeVoiceTool(businessId, name, args, ctx);
  }

  private async executeVoiceTool(
    businessId: string,
    name: string,
    args: Record<string, unknown>,
    ctx: CallContext,
  ): Promise<unknown> {
    switch (name) {
      case 'calendar_check_conflicts':
        return this.flow.executeToolByName(businessId, 'calendar_check_conflicts', args);
      case 'bookings_create_booking': {
        // Reached only when dispatchVoiceTool admits it (see
        // PHONE_WRITES_OUTSIDE_THE_BOUNDARY). Even if PHONE_STREAM is later
        // classed as trusted, FU-ATLAS-VOICE-BOOKING-UNVERIFIED enforces
        // fail-closed two-identifier caller verification before booking.
        const verification = verifyVoiceBookingCaller(args, ctx);
        if (!verification.ok) {
          this.logger.warn(
            `bookings_create_booking refused on ${ctx.callSid}: ${verification.reason}`,
          );
          return { error: verification.reason };
        }
        const mapped: Record<string, unknown> = {
          contactName: verification.contactName,
          ...(verification.contactPhone ? { contactPhone: verification.contactPhone } : {}),
          ...(verification.contactEmail ? { contactEmail: verification.contactEmail } : {}),
          startTime: args.start,
          notes:
            args.notes ??
            `Phone booking via KEY receptionist${verification.contactPhone ? ` (${verification.contactPhone})` : ''}`,
        };
        const toolSight = await this.freshToolSight(ctx);
        return this.flow.executeToolByName(businessId, 'bookings_create_booking', mapped, {
          surface: PHONE_SURFACE,
          ...(toolSight ? { toolSight } : {}),
        });
      }
      case 'helpdesk_create_ticket':
        // KF-EXEC-ACTION-001: declared as the phone stream. Its business id now
        // comes from the signed tenant token (V1-14), but the action boundary
        // still classifies PHONE_STREAM as an untrusted-tenant surface (D1,
        // open under VOICE) and refuses it. The model is told nothing was
        // done, so it does not tell the caller a ticket exists.
        try {
          const toolSight = await this.freshToolSight(ctx);
          return await this.flow.executeToolByName(businessId, 'helpdesk_create_ticket', args, {
            surface: 'PHONE_STREAM',
            ...(toolSight ? { toolSight } : {}),
          });
        } catch (err) {
          this.logger.warn(
            `helpdesk_create_ticket refused on ${ctx.callSid}: ${err instanceof Error ? err.message : String(err)}`,
          );
          return {
            error: `A support ticket could not be created from this call. Nothing was done. ${PhoneVoiceService.nothingDoneNext(
              ctx,
              'Tell the caller the team will call them back.',
            )}`,
          };
        }
      default:
        return { error: `Unknown tool ${name}` };
    }
  }

  private async persistTranscript(ctx: Partial<CallContext>) {
    // Only a token-bound stream has a businessId. The write is scoped to it:
    // a call sid alone named a row in any tenant (V1-14).
    if (!ctx.callSid || !ctx.businessId || !ctx.transcript?.length) return;
    try {
      await (this.prisma.client as any).keyCallSession.updateMany({
        where: { callSid: ctx.callSid, businessId: ctx.businessId },
        data: {
          transcript: ctx.transcript as unknown as object,
          endedAt: new Date(),
        },
      });
    } catch (err) {
      this.logger.warn(`Failed to persist transcript for ${ctx.callSid}: ${(err as Error).message}`);
    }
  }
}
