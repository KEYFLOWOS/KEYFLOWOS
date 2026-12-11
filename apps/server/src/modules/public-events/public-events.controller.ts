import { Body, Controller, Inject, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { PublicEventsService } from './public-events.service';
import { PublicRateLimit, PublicRateLimitGuard } from '../../core/guards/public-rate-limit.guard';
import { Public } from '../../core/auth/public.decorator';

const VISITOR_COOKIE = 'kf_vid';
const COOKIE_MAX_AGE_DAYS = 365;

function readVisitorCookie(req: Request): string | null {
  const headerVid = req.headers['x-visitor-id'];
  if (typeof headerVid === 'string' && headerVid.trim()) return headerVid.trim();
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === VISITOR_COOKIE) return rest.join('=').trim() || null;
  }
  return null;
}

function writeVisitorCookie(res: Response, visitorId: string) {
  const maxAge = COOKIE_MAX_AGE_DAYS * 24 * 60 * 60;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${VISITOR_COOKIE}=${encodeURIComponent(visitorId)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`,
  );
}

/**
 * V1-AR-ACCESS-1 (C-2, D-373): the events an anonymous storefront visitor may
 * record, exactly the ones the storefront sends (apps/web trackStoreEvent).
 * Every other canonical contact event (a payment, an invoice, a deal, a
 * deletion) is the business's own record, written by the server when it
 * happens, never by an unauthenticated caller. payment.completed is recorded by
 * StoreOrderService when the payment is confirmed.
 */
export const PUBLIC_TRACK_EVENT_TYPES: ReadonlySet<string> = new Set([
  'storefront.viewed',
  'product.viewed',
  'service.viewed',
  'cart.created',
  'checkout.started',
  'storefront.shared',
]);

type TrackBody = {
  type: string;
  sourceDetail?: string;
  referralCode?: string;
  data?: Record<string, unknown>;
  identity?: {
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    companyName?: string;
  };
};

@Controller('public-events')
export class PublicEventsController {
  constructor(@Inject(PublicEventsService) private readonly events: PublicEventsService) {}

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(120, 60_000)
  @Public('Anonymous storefront event tracking (rate-limited)')
  @Post('businesses/:businessId/track')
  async track(
    @Param('businessId') businessId: string,
    @Body() body: TrackBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const type = typeof body?.type === 'string' ? body.type.trim() : '';
    if (!type || !PUBLIC_TRACK_EVENT_TYPES.has(type)) {
      return { tracked: false, reason: 'invalid_type' };
    }

    const visitorId = readVisitorCookie(req);
    const result = await this.events.track({
      businessId,
      visitorId,
      type,
      sourceDetail: body.sourceDetail ?? null,
      referralCode: body.referralCode ?? null,
      data: (body.data ?? {}) as Prisma.InputJsonValue,
      identity: body.identity ?? null,
    });

    if (!visitorId || visitorId !== result.visitorId) {
      writeVisitorCookie(res, result.visitorId);
    }

    // V1-AR-ACCESS-1 (C-2): the internal contact id is not the visitor's to know.
    return {
      tracked: true,
      visitorId: result.visitorId,
      eventId: result.eventId,
    };
  }
}
