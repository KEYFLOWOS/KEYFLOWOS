import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@keyflow/db';
import {
  normalizeHexColor,
  synthesizeBrandKit,
  validateTrackingPixels,
  type BrandFontPairing,
  type LogoStyle,
  type TrackingPixelsInput,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { SiteService } from './site.service';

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
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SiteService) private readonly siteService: SiteService,
  ) {}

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
      fontPairing: kit.fontPairing,
      logoDataUri: kit.logoDataUri,
      faviconDataUri: kit.faviconDataUri,
    };
  }

  async setupBrandKit(businessId: string, input: SetupBrandKitInput) {
    const validatedTracking = input.tracking ? validateTrackingPixels(input.tracking) : undefined;
    const logoUrl = sanitizeOptionalAssetUrl(input.logoUrl, 'logoUrl');
    const faviconUrl = sanitizeOptionalAssetUrl(input.faviconUrl, 'faviconUrl');
    const website = sanitizeOptionalWebUrl(input.website, 'website');

    const socialUpdate: Record<string, string | null> = {};
    if (input.socialLinks) {
      const socialKeys = ['facebook', 'instagram', 'twitter', 'linkedin', 'tiktok', 'youtube', 'whatsapp'] as const;
      for (const key of socialKeys) {
        if (input.socialLinks[key] !== undefined) {
          const val = input.socialLinks[key];
          if (key === 'whatsapp' && typeof val === 'string' && /^\+?[0-9\s()-]{6,22}$/.test(val.trim())) {
            socialUpdate[key] = val.trim();
          } else {
            const sanitized = sanitizeOptionalWebUrl(val, `socialLinks.${key}`);
            if (sanitized !== undefined) socialUpdate[key] = sanitized;
          }
        }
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
          ...socialUpdate,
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

  async configureAndPublishWebsite(businessId: string, input: ConfigureWebsiteInput) {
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

    const service = await this.prisma.client.service.create({
      data: {
        businessId,
        name: cleanName,
        description: input.description?.trim() || null,
        duration,
        price: input.price,
        currency,
        bufferMins,
      },
      select: {
        id: true,
        name: true,
        description: true,
        duration: true,
        price: true,
        currency: true,
        bufferMins: true,
      },
    });

    return {
      ...service,
      publicBookingPath: business.slug ? `/book/${business.slug}` : null,
    };
  }
}
