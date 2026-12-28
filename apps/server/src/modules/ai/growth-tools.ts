import type { FlowTool, RiskTier } from './flow-tool-registry';
import type { ModuleRef } from '@nestjs/core';
import {
  buildUtmUrl,
  validateSocialPostBatch,
  type BrandFontPairing,
  type LogoStyle,
} from '@keyflow/shared';
import type { PrismaService } from '../../core/prisma/prisma.service';


export const GROWTH_FLOW_TOOLS: FlowTool[] = [
  {
    name: 'brand_generate_logo',
    description: 'Synthesize a deterministic geometric/monogram/emblem/wordmark SVG logo, 32x32 favicon, and industry-aligned brand color palette for the business (zero external AI cost), optionally saving it straight to the workspace brand kit.',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['business'],
    followOnSuggestions: ['brand_setup_kit', 'site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        businessName: { type: 'string', description: 'Override business name used for monogram/wordmark' },
        industry: { type: 'string', description: 'Business industry for harmonious palette recommendation' },
        tagline: { type: 'string', description: 'Optional tagline (rendered on wordmark style)' },
        style: { type: 'string', enum: ['geometric', 'monogram', 'emblem', 'wordmark'], description: 'Logo mark style' },
        primaryColor: { type: 'string', description: 'Optional hex primary color e.g. #F97316' },
        secondaryColor: { type: 'string', description: 'Optional hex secondary color e.g. #14B8A6' },
        accentColor: { type: 'string', description: 'Optional hex accent color' },
        fontPairing: { type: 'string', enum: ['modern', 'editorial', 'bold', 'minimal', 'luxe'], description: 'Typography pairing' },
        persist: { type: 'boolean', description: 'Persist synthesized logo, favicon, and colors to the workspace (default true)' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Synthesized brand logo and palette',
      fields: {
        persisted: { type: 'boolean', description: 'Whether saved to workspace' },
        initials: { type: 'string', description: 'Monogram initials' },
        style: { type: 'string', description: 'Logo style used' },
        primaryColor: { type: 'string', description: 'Primary hex color' },
        secondaryColor: { type: 'string', description: 'Secondary hex color' },
        fontPairing: { type: 'string', description: 'Typography pairing' },
        logoDataUri: { type: 'string', description: 'SVG data URI logo' },
        faviconDataUri: { type: 'string', description: 'SVG data URI favicon' },
      },
    },
  },
  {
    name: 'brand_setup_kit',
    description: 'Configure the complete business brand kit: logo URL, favicon, tagline, description, brand colors, font pairing, website URL, social media profile links, and marketing tracking pixels (Meta Pixel, GA4, TikTok Pixel).',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'medium',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/profile',
    changedEntities: ['business'],
    followOnSuggestions: ['site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        logoUrl: { type: 'string', description: 'Logo image URL or SVG data URI' },
        faviconUrl: { type: 'string', description: 'Favicon image URL or SVG data URI' },
        tagline: { type: 'string', description: 'Brand tagline' },
        description: { type: 'string', description: 'Business description' },
        primaryColor: { type: 'string', description: 'Primary hex color' },
        secondaryColor: { type: 'string', description: 'Secondary hex color' },
        accentColor: { type: 'string', description: 'Accent hex color' },
        fontPairing: { type: 'string', enum: ['modern', 'editorial', 'bold', 'minimal', 'luxe'], description: 'Font pairing' },
        website: { type: 'string', description: 'External website URL if linking an existing site' },
        facebook: { type: 'string', description: 'Facebook page URL' },
        instagram: { type: 'string', description: 'Instagram profile URL' },
        twitter: { type: 'string', description: 'X / Twitter profile URL' },
        linkedin: { type: 'string', description: 'LinkedIn page URL' },
        tiktok: { type: 'string', description: 'TikTok profile URL' },
        youtube: { type: 'string', description: 'YouTube channel URL' },
        whatsapp: { type: 'string', description: 'WhatsApp link or phone number' },
        metaPixelId: { type: 'string', description: 'Meta Pixel numeric ID (8-20 digits)' },
        ga4MeasurementId: { type: 'string', description: 'Google Analytics 4 ID (G-XXXXXXXXXX)' },
        tiktokPixelId: { type: 'string', description: 'TikTok Pixel ID' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Updated business brand kit and tracking configuration',
      fields: {
        id: { type: 'string', description: 'Business ID' },
        slug: { type: 'string', description: 'Public website slug' },
        primaryColor: { type: 'string', description: 'Primary brand color' },
        secondaryColor: { type: 'string', description: 'Secondary brand color' },
      },
    },
  },
  {
    name: 'site_configure_and_publish',
    description: 'Create, customize, and publish a user website (/book/<slug>): claims a unique slug, configures theme model, hero copy, sections, FAQs, policies, SEO metadata, and tracking pixels, and toggles live publishing.',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'medium',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['business'],
    followOnSuggestions: ['site_create_bookable_service', 'lead_form_create_and_embed'],
    parameters: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Desired lowercase URL slug (auto-generated from business name if omitted)' },
        publish: { type: 'boolean', description: 'Whether the website should be live/published (default true)' },
        themeModel: { type: 'string', description: 'Storefront theme model identifier' },
        heroTitle: { type: 'string', description: 'Hero headline' },
        heroSubtitle: { type: 'string', description: 'Hero subheadline' },
        ctaLabel: { type: 'string', description: 'Primary hero call-to-action label' },
        metaTitle: { type: 'string', description: 'SEO page title' },
        metaDescription: { type: 'string', description: 'SEO meta description' },
        ogImage: { type: 'string', description: 'OpenGraph share image URL' },
        metaPixelId: { type: 'string', description: 'Optional Meta Pixel ID' },
        ga4MeasurementId: { type: 'string', description: 'Optional GA4 Measurement ID' },
        tiktokPixelId: { type: 'string', description: 'Optional TikTok Pixel ID' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Published website details',
      fields: {
        businessId: { type: 'string', description: 'Business ID' },
        slug: { type: 'string', description: 'Active website slug' },
        published: { type: 'boolean', description: 'Live published state' },
        publicPath: { type: 'string', description: 'Public route path e.g. /book/<slug>' },
        updatedFields: { type: 'array', description: 'Storefront config sections updated' },
      },
    },
  },
  {
    name: 'site_create_bookable_service',
    description: 'Create and publish a bookable service offering so visitors can book it directly on the user website (/book/<slug>).',
    family: 'crud',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NONE',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/bookings',
    changedEntities: ['service'],
    followOnSuggestions: ['site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Service name' },
        description: { type: 'string', description: 'Service description' },
        durationMins: { type: 'number', description: 'Duration in minutes (5-480, default 60)' },
        price: { type: 'number', description: 'Service price in workspace currency' },
        currency: { type: 'string', description: 'Optional ISO currency code override' },
        bufferMins: { type: 'number', description: 'Buffer time between bookings in minutes' },
      },
      required: ['name', 'price'],
    },
    outputSchema: {
      type: 'object',
      description: 'Created bookable service',
      fields: {
        id: { type: 'string', description: 'Service ID' },
        name: { type: 'string', description: 'Service name' },
        duration: { type: 'number', description: 'Duration in minutes' },
        price: { type: 'number', description: 'Service price' },
        currency: { type: 'string', description: 'Currency code' },
        publicBookingPath: { type: 'string', description: 'Public booking website path' },
      },
    },
  },
  {
    name: 'lead_form_create_and_embed',
    description: 'Create an active lead capture form for marketing and return both the direct /widgets/form/<id> link and ready-to-paste iframe embed code for any website.',
    family: 'crud',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NONE',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['lead_form'],
    followOnSuggestions: ['site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Lead form title' },
        description: { type: 'string', description: 'Optional subtitle shown to visitors' },
        submitLabel: { type: 'string', description: 'Button label (default Submit)' },
        includePhone: { type: 'boolean', description: 'Include phone field (default true)' },
        includeCompany: { type: 'boolean', description: 'Include company field (default false)' },
        includeMessage: { type: 'boolean', description: 'Include notes/message field (default true)' },
      },
      required: ['name'],
    },
    outputSchema: {
      type: 'object',
      description: 'Created lead form and embed snippet',
      fields: {
        id: { type: 'string', description: 'Lead form ID' },
        name: { type: 'string', description: 'Lead form title' },
        widgetPath: { type: 'string', description: 'Public frameable widget path /widgets/form/<id>' },
        embedHtml: { type: 'string', description: 'Ready-to-paste iframe snippet for external websites' },
      },
    },
  },
  {
    name: 'domain_connect_and_verify',
    description: 'Attach a custom domain (apex or subdomain such as shop.example.com) to the user website, return required DNS TXT + CNAME records, or run live DNS verification to activate HTTPS routing.',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'medium',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['business'],
    followOnSuggestions: ['site_configure_and_publish', 'website_generate_embeds'],
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['connect', 'verify', 'status', 'remove'], description: 'Operation to perform: connect a domain, verify DNS, check status, or remove' },
        domain: { type: 'string', description: 'Domain name to connect (e.g. shop.example.com or example.com); required when action is connect' },
      },
      required: ['action'],
    },
    outputSchema: {
      type: 'object',
      description: 'Custom domain state and DNS records',
      fields: {
        domain: { type: 'string', description: 'Normalized custom domain' },
        status: { type: 'string', description: 'pending_dns | verified' },
        txtHost: { type: 'string', description: 'DNS TXT verification host' },
        txtValue: { type: 'string', description: 'DNS TXT verification value' },
        cnameTarget: { type: 'string', description: 'DNS CNAME routing target' },
      },
    },
  },
  {
    name: 'website_import_existing',
    description: 'Link an existing external website URL, safely fetch public brand metadata (title, description, logo/favicon, theme color, and social links), and optionally apply it to the business brand kit.',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['business'],
    followOnSuggestions: ['website_generate_embeds', 'site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public https:// or http:// URL of the existing website to link/import' },
        applyToBrand: { type: 'boolean', description: 'Whether to apply extracted brand kit, website link, and social handles immediately (default true)' },
      },
      required: ['url'],
    },
    outputSchema: {
      type: 'object',
      description: 'Imported external website metadata and applied status',
      fields: {
        url: { type: 'string', description: 'Resolved public URL' },
        applied: { type: 'boolean', description: 'Whether brand kit was updated' },
        title: { type: 'string', description: 'Detected page title' },
        primaryColor: { type: 'string', description: 'Detected theme color if present' },
      },
    },
  },
  {
    name: 'website_generate_embeds',
    description: 'Generate ready-to-paste iframe embed snippets and direct URLs for connecting KEYFLOWOS booking, product cart, storefront, and lead forms to any external website (WordPress, Wix, Squarespace, Webflow, Shopify, custom HTML).',
    family: 'read',
    effectClass: 'READ',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 1 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: [],
    followOnSuggestions: ['lead_form_create_and_embed', 'domain_connect_and_verify'],
    parameters: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: ['dark', 'light'], description: 'Widget theme (default dark)' },
        formId: { type: 'string', description: 'Optional specific lead form ID to include an embed snippet for' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Storefront links and frameable widget embed HTML snippets',
      fields: {
        storefrontPath: { type: 'string', description: 'Hosted storefront path /book/<slug>' },
        customDomain: { type: 'string', description: 'Verified custom domain if configured' },
        bookingEmbedHtml: { type: 'string', description: 'Iframe embed HTML for booking widget' },
        cartEmbedHtml: { type: 'string', description: 'Iframe embed HTML for product cart widget' },
      },
    },
  },
  {
    name: 'social_audit_connections',
    description: 'Audit all social media channel connections (Facebook, Instagram, LinkedIn, X/Twitter, TikTok), token health/expiry, OAuth credential readiness, and saved public profile handles.',
    family: 'read',
    effectClass: 'READ',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 1 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: [],
    followOnSuggestions: ['social_get_connect_links', 'social_sync_handles', 'social_create_post'],
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Per-platform social OAuth connection status and saved profile handles',
      fields: {
        connectedCount: { type: 'number', description: 'Number of active connected OAuth channels' },
        expiringSoonCount: { type: 'number', description: 'Number of tokens expiring within 24 hours' },
        platforms: { type: 'array', description: 'Per-platform OAuth readiness and expiry details' },
      },
    },
  },
  {
    name: 'social_get_connect_links',
    description: 'Return exact OAuth connect endpoints and setup instructions so the user can link Facebook, Instagram, LinkedIn, X/Twitter, or TikTok to KEYFLOWOS for automated publishing.',
    family: 'read',
    effectClass: 'READ',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 1 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: [],
    followOnSuggestions: ['social_audit_connections', 'social_create_post'],
    parameters: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'TWITTER', 'TIKTOK', 'ALL'], description: 'Specific platform or ALL (default ALL)' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'OAuth connect URLs and readiness per requested platform',
      fields: {
        setupRoute: { type: 'string', description: 'In-app social connections route (/app/social)' },
        links: { type: 'array', description: 'Per-platform connect endpoints and credential status' },
      },
    },
  },
  {
    name: 'social_sync_handles',
    description: 'Save or update public social media profile URLs/handles (Instagram, Facebook, LinkedIn, X/Twitter, TikTok, YouTube, WhatsApp) on the business profile and public website footer/header.',
    family: 'execute',
    effectClass: 'INTERNAL_WRITE',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 2 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: ['business'],
    followOnSuggestions: ['social_audit_connections', 'site_configure_and_publish'],
    parameters: {
      type: 'object',
      properties: {
        facebook: { type: 'string', description: 'Facebook page URL or handle' },
        instagram: { type: 'string', description: 'Instagram profile URL or handle' },
        twitter: { type: 'string', description: 'X / Twitter profile URL or handle' },
        linkedin: { type: 'string', description: 'LinkedIn profile or company URL' },
        tiktok: { type: 'string', description: 'TikTok profile URL or handle' },
        youtube: { type: 'string', description: 'YouTube channel URL' },
        whatsapp: { type: 'string', description: 'WhatsApp link or business number' },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Updated business social media profile links',
      fields: {
        id: { type: 'string', description: 'Business ID' },
        slug: { type: 'string', description: 'Public website slug' },
      },
    },
  },
  {
    name: 'growth_presence_audit',
    description: 'Run a 100-point zero-AI deterministic readiness audit across Brand Kit, WCAG 2.2 contrast, Website publishing, Custom Domain DNS/SSL, Tracking Pixels, Social Connections, Lead Forms, Email Deliverability (SPF/DMARC/MX), and Schema.org JSON-LD.',
    family: 'read',
    effectClass: 'READ',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 1 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: [],
    followOnSuggestions: ['brand_generate_logo', 'site_configure_and_publish', 'domain_connect_and_verify', 'social_get_connect_links'],
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: '100-point deterministic Brand, Website, Social, and Marketing readiness audit',
      fields: {
        score: { type: 'number', description: 'Composite score out of 100' },
        grade: { type: 'string', description: 'Letter grade A-F' },
        publicSiteUrl: { type: 'string', description: 'Active public website URL' },
        nextBestActions: { type: 'array', description: 'Prioritized concrete fixes ranked by point impact' },
      },
    },
  },
  {
    name: 'social_validate_and_utm',
    description: 'Deterministically validate a social post against exact platform specs (character caps, X t.co 23-char URLs, hashtag ceilings, Instagram/TikTok media requirements) and optionally build a canonical UTM-tracked attribution URL (zero AI).',
    family: 'read',
    effectClass: 'READ',
    idempotency: 'NATURAL',
    reversibility: 'REVERSIBLE',
    contractVersion: 1,
    riskLevel: 'low',
    riskTier: 1 as RiskTier,
    manualEquivalentRoute: '/app/store',
    changedEntities: [],
    followOnSuggestions: ['social_create_post', 'social_publish_post'],
    parameters: {
      type: 'object',
      properties: {
        platforms: { type: 'array', items: { type: 'string' }, description: 'Target platforms: FACEBOOK, INSTAGRAM, LINKEDIN, TWITTER, TIKTOK' },
        content: { type: 'string', description: 'Draft post copy to validate' },
        mediaUrls: { type: 'array', items: { type: 'string' }, description: 'Optional media URLs attached to the post' },
        utmBaseUrl: { type: 'string', description: 'Optional destination URL to attach canonical UTM parameters to' },
        utmCampaign: { type: 'string', description: 'Optional UTM campaign name' },
      },
      required: ['platforms', 'content'],
    },
    outputSchema: {
      type: 'object',
      description: 'Platform spec validation results and optional UTM URLs',
      fields: {
        allValid: { type: 'boolean', description: 'Whether the post passes all targeted platform specs' },
        results: { type: 'array', description: 'Per-platform weighted char count, hashtag count, and validation issues' },
      },
    },
  },

];


const optStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const optNullStr = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === 'string' ? v : undefined;

export interface GrowthToolExecContext {
  moduleRef: ModuleRef;
  prisma: PrismaService;
}

export const GROWTH_TOOL_NAMES = new Set<string>([
  'brand_generate_logo',
  'brand_setup_kit',
  'site_configure_and_publish',
  'site_create_bookable_service',
  'lead_form_create_and_embed',
  'domain_connect_and_verify',
  'website_import_existing',
  'website_generate_embeds',
  'growth_presence_audit',
  'social_audit_connections',
  'social_get_connect_links',
  'social_sync_handles',
  'social_validate_and_utm',
]);

export async function executeGrowthTool(
  ctx: GrowthToolExecContext,
  businessId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  switch (toolName) {
      case 'brand_generate_logo': {
        const a = args;
          const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
          if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
          return setupSvc.generateLogo(businessId, {
            businessName: typeof a.businessName === 'string' ? a.businessName : undefined,
            industry: typeof a.industry === 'string' ? a.industry : undefined,
            tagline: typeof a.tagline === 'string' ? a.tagline : undefined,
            style: optStr(a.style) as LogoStyle | undefined,
            primaryColor: optStr(a.primaryColor),
            secondaryColor: optStr(a.secondaryColor),
            accentColor: optStr(a.accentColor),
            fontPairing: optStr(a.fontPairing) as BrandFontPairing | undefined,
            persist: a.persist !== false,
        });
      }

      case 'brand_setup_kit': {
        const a = args;
          const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
          if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
          const hasSocial = ['facebook', 'instagram', 'twitter', 'linkedin', 'tiktok', 'youtube', 'whatsapp'].some(
            (k) => a[k] !== undefined,
          );
          const hasTracking = ['metaPixelId', 'ga4MeasurementId', 'tiktokPixelId'].some((k) => a[k] !== undefined);
          return setupSvc.setupBrandKit(businessId, {
            logoUrl: optNullStr(a.logoUrl),
            faviconUrl: optNullStr(a.faviconUrl),
            tagline: optNullStr(a.tagline),
            description: optNullStr(a.description),
            primaryColor: optStr(a.primaryColor),
            secondaryColor: optStr(a.secondaryColor),
            accentColor: optStr(a.accentColor),
            fontPairing: optStr(a.fontPairing) as BrandFontPairing | undefined,
            website: optNullStr(a.website),
            ...(hasSocial
              ? {
                  socialLinks: {
                    facebook: optNullStr(a.facebook),
                    instagram: optNullStr(a.instagram),
                    twitter: optNullStr(a.twitter),
                    linkedin: optNullStr(a.linkedin),
                    tiktok: optNullStr(a.tiktok),
                    youtube: optNullStr(a.youtube),
                    whatsapp: optNullStr(a.whatsapp),
                  },
                }
              : {}),
            ...(hasTracking
              ? {
                  tracking: {
                    metaPixelId: optNullStr(a.metaPixelId),
                    ga4MeasurementId: optNullStr(a.ga4MeasurementId),
                    tiktokPixelId: optNullStr(a.tiktokPixelId),
                  },
                }
              : {}),
        });
      }

      case 'site_configure_and_publish': {
        const a = args;
          const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
          if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
          const hasSeo = a.metaTitle !== undefined || a.metaDescription !== undefined || a.ogImage !== undefined;
          const hasTracking = a.metaPixelId !== undefined || a.ga4MeasurementId !== undefined || a.tiktokPixelId !== undefined;
          return setupSvc.configureAndPublishWebsite(businessId, {
            slug: optStr(a.slug),
            publish: typeof a.publish === 'boolean' ? a.publish : true,
            themeModel: optStr(a.themeModel),
            heroTitle: optStr(a.heroTitle),
            heroSubtitle: optStr(a.heroSubtitle),
            ctaLabel: optStr(a.ctaLabel),
            ...(hasSeo
              ? {
                  seo: {
                    metaTitle: optStr(a.metaTitle),
                    metaDescription: optStr(a.metaDescription),
                    ogImage: optStr(a.ogImage),
                  },
                }
              : {}),
            ...(hasTracking
              ? {
                  tracking: {
                    metaPixelId: optNullStr(a.metaPixelId),
                    ga4MeasurementId: optNullStr(a.ga4MeasurementId),
                    tiktokPixelId: optNullStr(a.tiktokPixelId),
                  },
                }
              : {}),
        });
      }

      case 'site_create_bookable_service': {
        const a = args;
          const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
          if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
          return setupSvc.createBookableService(businessId, {
            name: String(a.name ?? ''),
            description: typeof a.description === 'string' ? a.description : undefined,
            durationMins: a.durationMins !== undefined ? Number(a.durationMins) : undefined,
            price: Number(a.price),
            currency: typeof a.currency === 'string' ? a.currency : undefined,
            bufferMins: a.bufferMins !== undefined ? Number(a.bufferMins) : undefined,
        });
      }

      case 'lead_form_create_and_embed': {
        const a = args;
          const { LeadFormsService: LeadFormsSvc } = await import('../lead-forms/lead-forms.service');
          const leadFormsSvc = ctx.moduleRef.get(LeadFormsSvc, { strict: false });
          if (!leadFormsSvc) throw new Error('LeadFormsService unavailable');
          const fields: Array<{ name: string; label: string; type: string; required: boolean }> = [
            { name: 'firstName', label: 'Full Name', type: 'text', required: true },
            { name: 'email', label: 'Email', type: 'email', required: true },
          ];
          if (a.includePhone !== false) fields.push({ name: 'phone', label: 'Phone', type: 'tel', required: false });
          if (a.includeCompany === true) fields.push({ name: 'company', label: 'Company', type: 'text', required: false });
          if (a.includeMessage !== false) fields.push({ name: 'notes', label: 'How can we help?', type: 'textarea', required: false });

          const form = await leadFormsSvc.createForm({
            businessId,
            name: String(a.name ?? 'Contact Us').trim() || 'Contact Us',
            description: typeof a.description === 'string' ? a.description : undefined,
            fields,
            settings: {
              submitLabel: typeof a.submitLabel === 'string' && a.submitLabel.trim() ? a.submitLabel.trim() : 'Submit',
            },
          });
          const widgetPath = `/widgets/form/${form.id}`;
          return {
            id: form.id,
            name: form.name,
            widgetPath,
            embedHtml: `<iframe src="${widgetPath}" width="100%" height="540" style="border:0;border-radius:12px" loading="lazy" title="${form.name.replace(/"/g, '&quot;')}"></iframe>`,
          };
      }

      case 'domain_connect_and_verify': {
        const a = args;
          const { CustomDomainService: DomainSvc } = await import('../site/custom-domain.service');
          const domainSvc = ctx.moduleRef.get(DomainSvc, { strict: false });
          if (!domainSvc) throw new Error('CustomDomainService unavailable');
          const op = String(a.action ?? 'status').toLowerCase();
          if (op === 'connect') {
            if (typeof a.domain !== 'string' || !a.domain.trim()) {
              throw new Error('domain is required when action is connect');
            }
            return domainSvc.connectDomain(businessId, a.domain);
          }
          if (op === 'verify') {
            return domainSvc.verifyDomain(businessId);
          }
          if (op === 'remove') {
            return domainSvc.removeDomain(businessId);
          }
          return (await domainSvc.getDomainStatus(businessId)) ?? { status: 'not_configured', domain: null };
      }

      case 'website_import_existing': {
        const a = args;
          const { ExternalWebsiteImporterService: ImporterSvc } = await import('../site/external-website-importer.service');
          const importerSvc = ctx.moduleRef.get(ImporterSvc, { strict: false });
          if (!importerSvc) throw new Error('ExternalWebsiteImporterService unavailable');
          if (typeof a.url !== 'string' || !a.url.trim()) {
            throw new Error('url is required');
          }
          const applyToBrand = a.applyToBrand !== false;
          return importerSvc.importWebsite(businessId, a.url, { persist: applyToBrand });
      }

      case 'website_generate_embeds': {
        const biz = await ctx.prisma.client.business.findFirst({
          where: { id: businessId, deletedAt: null },
          select: { id: true, slug: true, primaryColor: true, metaData: true },
        });
        if (!biz) throw new Error('Business not found');
        const slug = biz.slug || biz.id;
        const theme = args.theme === 'light' ? 'light' : 'dark';
        const color = encodeURIComponent(biz.primaryColor || '#f97316');
        const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').replace(/\/$/, '');
        const storefrontPath = `/book/${encodeURIComponent(slug)}`;
        const bookingUrl = `${base}/widgets/booking/${encodeURIComponent(slug)}?theme=${theme}&primary=${color}`;
        const cartUrl = `${base}/widgets/cart/${encodeURIComponent(slug)}?theme=${theme}&primary=${color}`;
        const formId = typeof args.formId === 'string' && args.formId.trim() ? args.formId.trim() : null;
        const formUrl = formId ? `${base}/widgets/form/${encodeURIComponent(formId)}?theme=${theme}&primary=${color}` : null;
        const meta = (biz.metaData && typeof biz.metaData === 'object' ? biz.metaData : {}) as Record<string, unknown>;
        const sf = (meta.storefront && typeof meta.storefront === 'object' ? meta.storefront : {}) as Record<string, unknown>;
        const customDomain = typeof sf.customDomain === 'string' && sf.customDomainVerified === true ? sf.customDomain : null;

        return {
          storefrontPath,
          storefrontUrl: `${base}${storefrontPath}`,
          customDomain,
          bookingWidgetUrl: bookingUrl,
          cartWidgetUrl: cartUrl,
          formWidgetUrl: formUrl,
          bookingEmbedHtml: `<iframe src="${bookingUrl}" width="100%" height="600" style="border:0;border-radius:16px" loading="lazy" title="Book Online"></iframe>`,
          cartEmbedHtml: `<iframe src="${cartUrl}" width="100%" height="700" style="border:0;border-radius:16px" loading="lazy" title="Shop Online"></iframe>`,
          formEmbedHtml: formUrl
            ? `<iframe src="${formUrl}" width="100%" height="540" style="border:0;border-radius:12px" loading="lazy" title="Contact Form"></iframe>`
            : null,
        };
      }

      case 'social_audit_connections': {
        const { SocialTokenRefreshService: RefreshSvc } = await import('../social/social-token-refresh.service');
          const refreshSvc = ctx.moduleRef.get(RefreshSvc, { strict: false });
        if (!refreshSvc) throw new Error('SocialTokenRefreshService unavailable');
        const readiness = await refreshSvc.getConnectionReadiness(businessId);
        const biz = await ctx.prisma.client.business.findFirst({
          where: { id: businessId, deletedAt: null },
          select: {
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
          ...readiness,
          profileHandles: biz ?? {},
        };
      }

      case 'social_get_connect_links': {
        const { SocialTokenRefreshService: RefreshSvc } = await import('../social/social-token-refresh.service');
          const refreshSvc = ctx.moduleRef.get(RefreshSvc, { strict: false });
        if (!refreshSvc) throw new Error('SocialTokenRefreshService unavailable');
        const readiness = await refreshSvc.getConnectionReadiness(businessId);
        const requested = typeof args.platform === 'string' ? args.platform.trim().toUpperCase() : 'ALL';
        const filtered =
          requested && requested !== 'ALL'
            ? readiness.platforms.filter((p) => p.platform === requested)
            : readiness.platforms;
        return {
          setupRoute: '/app/store',
          links: filtered.map((p) => ({
            platform: p.platform,
            connected: p.connected,
            oauthCredentialsConfigured: p.oauthCredentialsConfigured,
            connectEndpoint: p.connectEndpoint,
            setupPath: p.setupPath,
          })),
        };
      }

      case 'social_sync_handles': {
        const a = args;
          const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
          if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
          return setupSvc.setupBrandKit(businessId, {
            socialLinks: {
              ...(typeof a.facebook === 'string' ? { facebook: a.facebook } : {}),
              ...(typeof a.instagram === 'string' ? { instagram: a.instagram } : {}),
              ...(typeof a.twitter === 'string' ? { twitter: a.twitter } : {}),
              ...(typeof a.linkedin === 'string' ? { linkedin: a.linkedin } : {}),
              ...(typeof a.tiktok === 'string' ? { tiktok: a.tiktok } : {}),
              ...(typeof a.youtube === 'string' ? { youtube: a.youtube } : {}),
              ...(typeof a.whatsapp === 'string' ? { whatsapp: a.whatsapp } : {}),
            },
        });
      }

      case 'growth_presence_audit': {
        const { BrandSiteSetupService: SetupSvc } = await import('../site/brand-site-setup.service');
          const setupSvc = ctx.moduleRef.get(SetupSvc, { strict: false });
        if (!setupSvc) throw new Error('BrandSiteSetupService unavailable');
        return setupSvc.runGrowthPresenceAudit(businessId);
      }

      case 'social_validate_and_utm': {
        const platforms = Array.isArray(args.platforms)
          ? args.platforms.filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
          : ['INSTAGRAM', 'LINKEDIN', 'TWITTER'];
        const content = typeof args.content === 'string' ? args.content : '';
        const mediaUrls = Array.isArray(args.mediaUrls)
          ? args.mediaUrls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
          : [];
        const validation = validateSocialPostBatch(platforms, content, mediaUrls);
        let utmLinks: Record<string, string> | undefined;
        if (typeof args.utmBaseUrl === 'string' && args.utmBaseUrl.trim()) {
          const campaign =
            typeof args.utmCampaign === 'string' && args.utmCampaign.trim() ? args.utmCampaign.trim() : 'organic_social';
          utmLinks = {};
          for (const p of platforms) {
            utmLinks[p.toUpperCase()] = buildUtmUrl({
              baseUrl: args.utmBaseUrl.trim(),
              source: p.toLowerCase(),
              medium: 'social',
              campaign,
            });
          }
        }
        return {
          computedDeterministically: true,
          ...validation,
          ...(utmLinks ? { utmLinks } : {}),
        };
      }

    default:
      return undefined;
  }
}
