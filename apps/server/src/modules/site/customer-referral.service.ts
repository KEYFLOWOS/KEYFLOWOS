import { BadRequestException, Inject, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogService } from '../catalog/catalog.service';

/**
 * Customer-facing referral surface (S5).
 *
 * A customer who has a confirmed booking or paid order holds a personal
 * referral code. The code is deterministically derived from
 * `(businessId, contact email)` so the same customer always gets the same
 * code — share it twice, attribute either click.
 *
 * Codes are NOT secrets: they're identifiers that route attribution
 * back to a contact when a new visitor lands with `?ref=<code>`. We
 * never expose contact internals to the public surface.
 *
 * V1-AR-ACCESS-2 (C-8): the public route answers one uniform body for any
 * email, so it states nothing about who is a customer of the store, and it
 * never carries the code or a link. Delivering the link to the customer's own
 * address is a follow-up (no email template exists for it yet). The route
 * serves an open storefront only.
 */
export const CUSTOMER_REFERRAL_ANSWER = {
  received: true,
  message: 'Thank you. Your request has been received.',
} as const;

@Injectable()
export class CustomerReferralService {
  private readonly logger = new Logger(CustomerReferralService.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  private codeFor(businessId: string, email: string): string {
    const norm = `${businessId}:${email.trim().toLowerCase()}`;
    // 10-char base32 of sha256 — short enough to share, long enough
    // to avoid collisions across the universe of customers.
    const digest = createHash('sha256').update(norm).digest('base64url');
    return digest.slice(0, 10).replace(/[^a-zA-Z0-9]/g, 'X').toUpperCase();
  }

  /**
   * Look up a customer by storefront slug + email. For an eligible customer
   * (a confirmed booking or a paid order) the referral code is stamped on the
   * contact; the answer is the same uniform body whatever the outcome.
   */
  async getReferralForCustomer(slug: string, email: string) {
    if (!email || !email.trim()) throw new BadRequestException('Email is required');
    const business = await this.prisma.client.business.findFirst({
      where: { slug, deletedAt: null },
      select: { id: true },
    });
    if (!business) throw new NotFoundException('Storefront not found');
    // A closed store answers the 404 of an unknown one (CatalogService.assertPublicStore).
    await this.catalog.assertPublicStore(business.id);

    const normalizedEmail = email.trim().toLowerCase();

    const [paidOrders, completedBookings] = await Promise.all([
      this.prisma.client.marketplaceOrder.count({
        where: {
          businessId: business.id,
          customerEmail: { equals: normalizedEmail, mode: 'insensitive' },
          paymentStatus: { in: ['PAID', 'COMPLETED'] },
        },
      }),
      this.prisma.client.booking.count({
        where: {
          businessId: business.id,
          contact: { emailNormalized: normalizedEmail },
          status: { in: ['CONFIRMED', 'COMPLETED'] },
        },
      }),
    ]);

    if (paidOrders > 0 || completedBookings > 0) {
      // Started, not awaited: the answer does not wait for the stamp, so every
      // request is answered after the same work (review round 2).
      void this.stampReferralCode(business.id, normalizedEmail);
    }

    return { ...CUSTOMER_REFERRAL_ANSWER };
  }

  /**
   * Best-effort: stamp the code onto the contact so referral attribution can
   * credit the original customer when a new lead lands carrying `?ref=<code>`.
   * One key is merged into the contact's custom fields in a single statement;
   * the rest of the object is left as stored. Runs off the response path; its
   * errors are logged, never answered.
   */
  private async stampReferralCode(businessId: string, normalizedEmail: string): Promise<void> {
    try {
      const code = this.codeFor(businessId, normalizedEmail);
      const contact = await this.prisma.client.contact.findFirst({
        where: { businessId, emailNormalized: normalizedEmail },
        select: { id: true },
      });
      if (!contact) return;
      await this.prisma.client.$executeRaw`
        UPDATE contacts
           SET custom = (CASE WHEN jsonb_typeof(custom) = 'object' THEN custom ELSE '{}'::jsonb END)
                        || jsonb_build_object('referralOwnerCode', ${code}::text)
         WHERE id = ${contact.id} AND business_id = ${businessId}`;
    } catch (err: unknown) {
      this.logger.warn(`Referral code stamp skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
