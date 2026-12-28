import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as dns from 'dns/promises';
import type { Prisma } from '@keyflow/db';
import { isBusinessOwnerMember } from '../../core/auth/business-owner';
import {
  buildOrganizationJsonLd,
  computeGrowthPresenceAudit,
  deriveAccessibleBrandTokens,
  normalizeHexColor,
  synthesizeBrandKit,
  validateTrackingPixels,
  type BrandFontPairing,
  type LogoStyle,
  type TrackingPixelsInput,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { CatalogService } from '../catalog/catalog.service';
import { SiteService } from './site.service';

export interface EmailDnsResolverLike {
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveMx(hostname: string): Promise<Array<{ exchange: string; priority: number }>>;
}

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/;
const SAFE_HTTP_URL_RE = /^https?:\/\/[^\s<>"']+$/i;
const SAFE_LOGO_DATA_URI_RE = /^data:image\/(svg\+xml|png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const VALID_FONT_PAIRINGS = new Set<BrandFontPairing>(['modern', 'editorial', 'bold', 'minimal', 'luxe']);
const VALID_LOGO_STYLES = new Set<LogoStyle>(['geometric', 'monogram', 'emblem', 'wordmark']);

export interface GenerateLogoInput {
  businessName?: string;
  industry?: string;
  tagline?: string;
  style?: LogoStyle;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  fontPairing?: BrandFontPairing;
  persist?: boolean;
}

export interface SetupBrandKitInput {
  logoUrl?: string | null;
  faviconUrl?: string | null;
  tagline?: string | null;
  description?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  fontPairing?: BrandFontPairing;
  website?: string | null;
  socialLinks?: {
    facebook?: string | null;
    instagram?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
    tiktok?: string | null;
    youtube?: string | null;
    whatsapp?: string | null;
  };
  tracking?: TrackingPixelsInput;
}

export interface ConfigureWebsiteInput {
  slug?: string;
  publish?: boolean;
  themeModel?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  ctaLabel?: string;
  sections?: Array<{ id: string; enabled: boolean; order?: number }>;
  faqEntries?: Array<{ question: string; answer: string }>;
  policies?: Record<string, string>;
  contactOptions?: Record<string, unknown>;
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    ogImage?: string;
  };
  tracking?: TrackingPixelsInput;
}

export interface CreateBookableServiceInput {
  name: string;
  description?: string;
  durationMins?: number;
  price: number;
  currency?: string;
  bufferMins?: number;
}

export function slugifyBusinessName(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return base.length >= 3 ? base : `biz-${base || 'site'}`;
}

function sanitizeOptionalAssetUrl(value: string | null | undefined, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') || SAFE_HTTP_URL_RE.test(trimmed) || SAFE_LOGO_DATA_URI_RE.test(trimmed)) {
    return trimmed;
  }
  throw new BadRequestException(`Invalid ${field}: expected https:// URL, relative path, or image data URI`);
}

function sanitizeOptionalWebUrl(value: string | null | undefined, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
    return parsed.toString();
  } catch {
    throw new BadRequestException(`Invalid ${field} URL`);
  }
}

@Injectable()
export class BrandSiteSetupService {
  private readonly emailDnsResolver: EmailDnsResolverLike;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SiteService) private readonly siteService: SiteService,
    @Optional() @Inject(CatalogService) private readonly catalogService?: CatalogService,
    @Optional() emailDnsResolver?: EmailDnsResolverLike,
  ) {
    this.emailDnsResolver = emailDnsResolver ?? dns;
  }

  async generateLogo(businessId: string, input: GenerateLogoInput) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { id: true, name: true, industry: true, tagline: true, primaryColor: true, secondaryColor: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const style: LogoStyle = input.style && VALID_LOGO_STYLES.has(input.style) ? input.style : 'geometric';
    const fontPairing = input.fontPairing && VALID_FONT_PAIRINGS.has(input.fontPairing) ? input.fontPairing : undefined;

    const kit = synthesizeBrandKit({
      businessName: input.businessName?.trim() || business.name,
      industry: input.industry ?? business.industry,
      tagline: input.tagline ?? business.tagline,
      style,
      primaryColor: input.primaryColor ?? business.primaryColor,
      secondaryColor: input.secondaryColor ?? business.secondaryColor,
      accentColor: input.accentColor,
      fontPairing,
    });

    if (input.persist !== false) {
      await this.setupBrandKit(businessId, {
        logoUrl: kit.logoDataUri,
        faviconUrl: kit.faviconDataUri,
        primaryColor: kit.primaryColor,
        secondaryColor: kit.secondaryColor,
        accentColor: kit.accentColor,
        fontPairing: kit.fontPairing,
        ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
      });
    }

    return {
      persisted: input.persist !== false,
      initials: kit.initials,
      style: kit.style,
      primaryColor: kit.primaryColor,
      secondaryColor: kit.secondaryColor,
      accentColor: kit.accentColor,
      accessibleTokens: deriveAccessibleBrandTokens(kit.primaryColor),
      fontPairing: kit.fontPairing,
      logoDataUri: kit.logoDataUri,
      faviconDataUri: kit.faviconDataUri,
    };
  }

  private async assertBrandOwner(
    businessId: string,
    actor?: { id?: string; role?: string },
  ): Promise<void> {
    if (!actor) return;
    if (actor.role === 'SUPER_ADMIN') return;
    if (actor.id && (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id))) return;
    throw new ForbiddenException('Only the business owner can update brand identity, slug, or publishing status.');
  }

  async setupBrandKit(
    businessId: string,
    input: SetupBrandKitInput,
    actor?: { id?: string; role?: string },
  ) {
    await this.assertBrandOwner(businessId, actor);
    const validatedTracking = input.tracking ? validateTrackingPixels(input.tracking) : undefined;
    const logoUrl = sanitizeOptionalAssetUrl(input.logoUrl, 'logoUrl');
    const faviconUrl = sanitizeOptionalAssetUrl(input.faviconUrl, 'faviconUrl');
    const website = sanitizeOptionalWebUrl(input.website, 'website');

    let socialFacebook: string | null | undefined;
    let socialInstagram: string | null | undefined;
    let socialTwitter: string | null | undefined;
    let socialLinkedin: string | null | undefined;
    let socialTiktok: string | null | undefined;
    let socialYoutube: string | null | undefined;
    let socialWhatsapp: string | null | undefined;
    if (input.socialLinks) {
      if (input.socialLinks.facebook !== undefined) {
        socialFacebook = sanitizeOptionalWebUrl(input.socialLinks.facebook, 'socialLinks.facebook');
      }
      if (input.socialLinks.instagram !== undefined) {
        socialInstagram = sanitizeOptionalWebUrl(input.socialLinks.instagram, 'socialLinks.instagram');
      }
      if (input.socialLinks.twitter !== undefined) {
        socialTwitter = sanitizeOptionalWebUrl(input.socialLinks.twitter, 'socialLinks.twitter');
      }
      if (input.socialLinks.linkedin !== undefined) {
        socialLinkedin = sanitizeOptionalWebUrl(input.socialLinks.linkedin, 'socialLinks.linkedin');
      }
      if (input.socialLinks.tiktok !== undefined) {
        socialTiktok = sanitizeOptionalWebUrl(input.socialLinks.tiktok, 'socialLinks.tiktok');
      }
      if (input.socialLinks.youtube !== undefined) {
        socialYoutube = sanitizeOptionalWebUrl(input.socialLinks.youtube, 'socialLinks.youtube');
      }
      if (input.socialLinks.whatsapp !== undefined) {
        const val = input.socialLinks.whatsapp;
        socialWhatsapp =
          typeof val === 'string' && /^\+?[0-9\s()-]{6,22}$/.test(val.trim())
            ? val.trim()
            : sanitizeOptionalWebUrl(val, 'socialLinks.whatsapp');
      }
    }

    const primaryColor = input.primaryColor ? normalizeHexColor(input.primaryColor, '#F97316') : undefined;
    const secondaryColor = input.secondaryColor ? normalizeHexColor(input.secondaryColor, '#14B8A6') : undefined;
    const accentColor = input.accentColor ? normalizeHexColor(input.accentColor, '#38BDF8') : undefined;
    const fontPairing = input.fontPairing && VALID_FONT_PAIRINGS.has(input.fontPairing) ? input.fontPairing : undefined;

    return this.prisma.client.$transaction(async (tx) => {
      const existing = await lockBusinessMeta(tx, businessId, { live: true });
      if (!existing) throw new NotFoundException('Business not found');

      const meta = ((existing.metaData as Record<string, unknown> | null) ?? {});
      const sf = ((meta.storefront as Record<string, unknown> | null) ?? {});
      const prevBrandKit = ((sf.brandKit as Record<string, unknown> | null) ?? {});
      const prevAppearance = ((sf.appearance as Record<string, unknown> | null) ?? {});
      const prevTracking = ((sf.tracking as Record<string, unknown> | null) ?? {});

      const nextBrandKit = {
        ...prevBrandKit,
        ...(faviconUrl !== undefined ? { faviconUrl } : {}),
        ...(accentColor !== undefined ? { accentColor } : {}),
        ...(fontPairing !== undefined ? { fontPairing } : {}),
      };
      const nextAppearance = {
        ...prevAppearance,
        ...(primaryColor !== undefined ? { primaryColor } : {}),
        ...(secondaryColor !== undefined ? { secondaryColor } : {}),
        ...(accentColor !== undefined ? { accentColor } : {}),
        ...(fontPairing !== undefined ? { fontPairing } : {}),
      };
      const nextTracking = validatedTracking ? { ...prevTracking, ...validatedTracking } : prevTracking;

      const updated = await tx.business.update({
        where: { id: businessId },
        data: {
          ...(logoUrl !== undefined ? { logoUrl } : {}),
          ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(primaryColor !== undefined ? { primaryColor } : {}),
          ...(secondaryColor !== undefined ? { secondaryColor } : {}),
          ...(website !== undefined ? { website } : {}),
          ...(socialFacebook !== undefined ? { facebook: socialFacebook } : {}),
          ...(socialInstagram !== undefined ? { instagram: socialInstagram } : {}),
          ...(socialTwitter !== undefined ? { twitter: socialTwitter } : {}),
          ...(socialLinkedin !== undefined ? { linkedin: socialLinkedin } : {}),
          ...(socialTiktok !== undefined ? { tiktok: socialTiktok } : {}),
          ...(socialYoutube !== undefined ? { youtube: socialYoutube } : {}),
          ...(socialWhatsapp !== undefined ? { whatsapp: socialWhatsapp } : {}),
          metaData: {
            ...meta,
            storefront: {
              ...sf,
              brandKit: nextBrandKit,
              appearance: nextAppearance,
              tracking: nextTracking,
            },
          } as unknown as Prisma.InputJsonValue,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          tagline: true,
          primaryColor: true,
          secondaryColor: true,
          website: true,
          facebook: true,
          instagram: true,
          twitter: true,
          linkedin: true,
          tiktok: true,
          youtube: true,
          whatsapp: true,
        },
      });

      return {
        ...updated,
        brandKit: nextBrandKit,
        tracking: nextTracking,
      };
    });
  }

  async configureAndPublishWebsite(
    businessId: string,
    input: ConfigureWebsiteInput,
    actor?: { id?: string; role?: string },
  ) {
    await this.assertBrandOwner(businessId, actor);
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { id: true, name: true, slug: true, storeEnabled: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    let targetSlug = business.slug;
    if (input.slug !== undefined) {
      const candidate = input.slug.trim().toLowerCase();
      if (!SLUG_RE.test(candidate)) {
        throw new BadRequestException('Slug must be 3-63 lowercase letters, numbers, or hyphens');
      }
      const conflict = await this.prisma.client.business.findFirst({
        where: { slug: candidate, id: { not: businessId }, deletedAt: null },
        select: { id: true },
      });
      if (conflict) throw new BadRequestException(`Slug "${candidate}" is already taken`);
      targetSlug = candidate;
    } else if (!targetSlug) {
      const base = slugifyBusinessName(business.name);
      targetSlug = base;
      for (let suffix = 2; suffix <= 25; suffix += 1) {
        const exists = await this.prisma.client.business.findFirst({
          where: { slug: targetSlug, id: { not: businessId }, deletedAt: null },
          select: { id: true },
        });
        if (!exists) break;
        targetSlug = `${base}-${suffix}`;
      }
    }

    const storefrontPatch: Record<string, unknown> = {};
    if (input.themeModel) storefrontPatch.appearance = { model: input.themeModel };
    if (input.heroTitle !== undefined || input.heroSubtitle !== undefined || input.ctaLabel !== undefined) {
      storefrontPatch.hero = {
        ...(input.heroTitle !== undefined ? { headline: input.heroTitle } : {}),
        ...(input.heroSubtitle !== undefined ? { subheadline: input.heroSubtitle } : {}),
        ...(input.ctaLabel !== undefined ? { ctaLabel: input.ctaLabel } : {}),
      };
    }
    if (input.sections) storefrontPatch.sections = input.sections;
    if (input.faqEntries) storefrontPatch.faqEntries = input.faqEntries;
    if (input.policies) storefrontPatch.policies = input.policies;
    if (input.contactOptions) storefrontPatch.contactOptions = input.contactOptions;
    if (input.seo) storefrontPatch.seo = input.seo;
    if (input.tracking) storefrontPatch.tracking = validateTrackingPixels(input.tracking);

    if (Object.keys(storefrontPatch).length > 0) {
      await this.siteService.updateStorefrontConfig(businessId, storefrontPatch);
    }

    const storeEnabled = input.publish ?? (business.storeEnabled || true);
    const updatedBiz = await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        slug: targetSlug,
        storeEnabled,
      },
      select: { id: true, name: true, slug: true, storeEnabled: true },
    });

    return {
      businessId: updatedBiz.id,
      slug: updatedBiz.slug,
      published: updatedBiz.storeEnabled,
      publicPath: updatedBiz.slug ? `/book/${updatedBiz.slug}` : null,
      updatedFields: Object.keys(storefrontPatch),
    };
  }

  async createBookableService(businessId: string, input: CreateBookableServiceInput) {
    const cleanName = input.name?.trim();
    if (!cleanName) throw new BadRequestException('Service name is required');
    if (typeof input.price !== 'number' || !Number.isFinite(input.price) || input.price < 0) {
      throw new BadRequestException('Service price must be a non-negative number');
    }

    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { id: true, slug: true, currency: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const duration = Math.max(5, Math.min(480, Math.round(input.durationMins ?? 60)));
    const bufferMins = Math.max(0, Math.min(180, Math.round(input.bufferMins ?? 0)));
    const currency = (input.currency?.trim() || business.currency || 'USD').toUpperCase();

    if (!this.catalogService) {
      throw new BadRequestException('CatalogService unavailable');
    }
    const created = await this.catalogService.createService({
      businessId,
      name: cleanName,
      description: input.description?.trim() || null,
      duration,
      price: input.price,
      bufferMins,
    });

    return {
      id: created.id,
      name: created.name,
      description: created.description,
      duration: created.duration,
      price: created.price,
      bufferMins: created.bufferMins,
      currency,
      publicBookingPath: business.slug ? `/book/${business.slug}` : null,
    };
  }

  /**
   * LC-D40a: Live DNS check for SPF, DMARC, and MX records on a custom domain (0 AI tokens).
   */
  async checkEmailDeliverabilityDns(rawDomain: string): Promise<{
    domain: string;
    hasSpf: boolean;
    hasDmarc: boolean;
    hasMx: boolean;
    spfRecord: string | null;
    dmarcRecord: string | null;
  }> {
    const domain = rawDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/\.+$/, '');

    const [txtRoot, txtDmarc, mxRecords] = await Promise.all([
      this.emailDnsResolver.resolveTxt(domain).catch(() => [] as string[][]),
      this.emailDnsResolver.resolveTxt(`_dmarc.${domain}`).catch(() => [] as string[][]),
      this.emailDnsResolver.resolveMx(domain).catch(() => [] as Array<{ exchange: string; priority: number }>),
    ]);

    const flatRoot = txtRoot.map((parts) => parts.join(''));
    const flatDmarc = txtDmarc.map((parts) => parts.join(''));
    const spfRecord = flatRoot.find((r) => /^v=spf1\b/i.test(r.trim())) ?? null;
    const dmarcRecord = flatDmarc.find((r) => /^v=dmarc1\b/i.test(r.trim())) ?? null;

    return {
      domain,
      hasSpf: Boolean(spfRecord),
      hasDmarc: Boolean(dmarcRecord),
      hasMx: mxRecords.length > 0,
      spfRecord,
      dmarcRecord,
    };
  }

  /**
   * LC-D40a: Full 100-point deterministic audit across Brand, WCAG contrast, Website,
   * Custom Domain, Tracking Pixels, Social Connections, Lead Forms, and Email Deliverability (0 AI tokens).
   */
  async runGrowthPresenceAudit(businessId: string) {
    const [business, serviceCount, productCount, connectedSocialCount, activeLeadFormCount] = await Promise.all([
      this.prisma.client.business.findFirst({
        where: { id: businessId, deletedAt: null },
        select: {
          id: true,
          name: true,
          slug: true,
          storeEnabled: true,
          logoUrl: true,
          primaryColor: true,
          tagline: true,
          description: true,
          email: true,
          phone: true,
          website: true,
          facebook: true,
          instagram: true,
          twitter: true,
          linkedin: true,
          tiktok: true,
          youtube: true,
          whatsapp: true,
          gmailEmail: true,
          gmailAccessToken: true,
          metaData: true,
        },
      }),
      this.prisma.client.service.count({ where: { businessId } }),
      this.prisma.client.product.count({ where: { businessId, deletedAt: null, isActive: true } }),
      this.prisma.client.socialConnection.count({ where: { businessId, status: 'CONNECTED' } }),
      this.prisma.client.leadForm.count({ where: { businessId, deletedAt: null, isActive: true } }),
    ]);

    if (!business) throw new NotFoundException('Business not found');

    const meta = (business.metaData && typeof business.metaData === 'object' ? business.metaData : {}) as Record<string, unknown>;
    const sf = (meta.storefront && typeof meta.storefront === 'object' ? meta.storefront : {}) as Record<string, unknown>;
    const brandKit = (sf.brandKit && typeof sf.brandKit === 'object' ? sf.brandKit : {}) as Record<string, unknown>;
    const seo = (sf.seo && typeof sf.seo === 'object' ? sf.seo : {}) as Record<string, unknown>;
    const tracking = (sf.tracking && typeof sf.tracking === 'object' ? sf.tracking : {}) as Record<string, unknown>;
    const domainCfg = (sf.customDomainConfig && typeof sf.customDomainConfig === 'object' ? sf.customDomainConfig : {}) as Record<string, unknown>;

    const customDomain = typeof sf.customDomain === 'string' && sf.customDomain.trim() ? sf.customDomain.trim() : null;
    const customDomainVerified = domainCfg.status === 'verified' || sf.customDomainVerified === true;

    const emailDns = customDomain ? await this.checkEmailDeliverabilityDns(customDomain) : null;

    const profileSocialUrls = [
      business.facebook,
      business.instagram,
      business.twitter,
      business.linkedin,
      business.tiktok,
      business.youtube,
      business.whatsapp,
    ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

    const hasTrackingPixel = Boolean(tracking.metaPixelId || tracking.ga4MeasurementId || tracking.tiktokPixelId);

    const audit = computeGrowthPresenceAudit({
      businessName: business.name,
      slug: business.slug,
      storeEnabled: business.storeEnabled,
      logoUrl: business.logoUrl,
      faviconUrl: typeof brandKit.faviconUrl === 'string' ? brandKit.faviconUrl : null,
      primaryColor: business.primaryColor,
      tagline: business.tagline,
      description: business.description,
      customDomain,
      customDomainVerified,
      metaTitle: typeof seo.metaTitle === 'string' ? seo.metaTitle : null,
      metaDescription: typeof seo.metaDescription === 'string' ? seo.metaDescription : null,
      hasTrackingPixel,
      serviceOrProductCount: serviceCount + productCount,
      connectedSocialOAuthCount: connectedSocialCount,
      profileSocialLinksCount: profileSocialUrls.length,
      activeLeadFormCount,
      gmailConnected: Boolean(business.gmailEmail && business.gmailAccessToken),
      emailDns,
    });

    const baseAppUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'https://keyflowos.com').replace(/\/$/, '');
    const publicSiteUrl =
      customDomain && customDomainVerified
        ? `https://${customDomain}`
        : business.slug
          ? `${baseAppUrl}/book/${encodeURIComponent(business.slug)}`
          : business.website || baseAppUrl;

    return {
      businessId: business.id,
      businessName: business.name,
      publicSiteUrl,
      accessibleTokens: deriveAccessibleBrandTokens(business.primaryColor || '#F97316'),
      emailDns,
      organizationJsonLd: buildOrganizationJsonLd({
        name: business.name,
        url: publicSiteUrl,
        logoUrl: business.logoUrl,
        description: business.description || business.tagline,
        email: business.email,
        phone: business.phone,
        sameAs: profileSocialUrls,
      }),
      ...audit,
    };
  }
}
