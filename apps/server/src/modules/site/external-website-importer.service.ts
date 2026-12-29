import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import * as dns from 'dns/promises';
import { isIP } from 'net';
import { BrandSiteSetupService } from './brand-site-setup.service';

export interface ImportedWebsiteData {
  url: string;
  finalUrl: string;
  title: string | null;
  description: string | null;
  ogImage: string | null;
  faviconUrl: string | null;
  themeColor: string | null;
  socialLinks: Partial<Record<'facebook' | 'instagram' | 'twitter' | 'linkedin' | 'tiktok' | 'youtube' | 'whatsapp', string>>;
  persisted: boolean;
}

const MAX_HTML_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 8_000;

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  if (isIP(clean) === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // AWS/GCP metadata + link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (isIP(clean) === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return true; // link-local
    return false;
  }
  return true;
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  quot: '"',
  '#39': "'",
  apos: "'",
  lt: '<',
  gt: '>',
};

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&(amp|quot|#39|apos|lt|gt);/gi, (match, ent: string) => HTML_ENTITIES[ent.toLowerCase()] ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, attrName: 'name' | 'property', key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const p1 = new RegExp(`<meta[^>]+${attrName}=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
  const p2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${escaped}["']`, 'i');
  const match = html.match(p1) || html.match(p2);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function resolveRelativeUrl(base: string, candidate: string | null): string | null {
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate.trim(), base);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function extractWebsiteMetadataFromHtml(html: string, baseUrl: string): Omit<ImportedWebsiteData, 'url' | 'finalUrl' | 'persisted'> {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title =
    extractMetaContent(html, 'property', 'og:title') ||
    (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : null);
  const description =
    extractMetaContent(html, 'property', 'og:description') ||
    extractMetaContent(html, 'name', 'description');
  const ogImage = resolveRelativeUrl(baseUrl, extractMetaContent(html, 'property', 'og:image'));
  const themeColorRaw = extractMetaContent(html, 'name', 'theme-color');
  const themeColor = themeColorRaw && /^#[0-9a-f]{6}$/i.test(themeColorRaw) ? themeColorRaw.toUpperCase() : null;

  const iconMatch =
    html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/i);
  const faviconUrl = resolveRelativeUrl(baseUrl, iconMatch?.[1] ?? '/favicon.ico');

  const socialLinks: ImportedWebsiteData['socialLinks'] = {};
  const hrefMatches = html.matchAll(/href=["'](https?:\/\/[^"'#\s]+)["']/gi);
  for (const m of hrefMatches) {
    const href = m[1];
    try {
      const host = new URL(href).hostname.toLowerCase();
      if (!socialLinks.instagram && /(?:^|\.)instagram\.com$/.test(host)) socialLinks.instagram = href;
      else if (!socialLinks.facebook && /(?:^|\.)facebook\.com$/.test(host)) socialLinks.facebook = href;
      else if (!socialLinks.linkedin && /(?:^|\.)linkedin\.com$/.test(host)) socialLinks.linkedin = href;
      else if (!socialLinks.twitter && /(?:^|\.)(?:twitter\.com|x\.com)$/.test(host)) socialLinks.twitter = href;
      else if (!socialLinks.tiktok && /(?:^|\.)tiktok\.com$/.test(host)) socialLinks.tiktok = href;
      else if (!socialLinks.youtube && /(?:^|\.)(?:youtube\.com|youtu\.be)$/.test(host)) socialLinks.youtube = href;
      else if (!socialLinks.whatsapp && /(?:^|\.)(?:wa\.me|api\.whatsapp\.com)$/.test(host)) socialLinks.whatsapp = href;
    } catch {
      // Ignore malformed link
    }
  }

  return { title, description, ogImage, faviconUrl, themeColor, socialLinks };
}

export interface WebsiteImporterDeps {
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family?: number }>>;
  fetchImpl?: typeof fetch;
}

@Injectable()
export class ExternalWebsiteImporterService {
  private readonly dnsLookup: (hostname: string) => Promise<Array<{ address: string; family?: number }>>;
  private readonly fetchImpl: typeof fetch;

  constructor(
    @Inject(BrandSiteSetupService) private readonly brandSiteSetup: BrandSiteSetupService,
    @Optional() deps?: WebsiteImporterDeps,
  ) {
    this.dnsLookup = deps?.dnsLookup ?? ((host: string) => dns.lookup(host, { all: true }));
    this.fetchImpl = deps?.fetchImpl ?? fetch;
  }

  private async assertSafePublicUrl(rawUrl: string): Promise<URL> {
    const trimmed = rawUrl.trim();
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new BadRequestException('Invalid website URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('Only http:// and https:// website URLs are supported');
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new BadRequestException('Private or local hostnames cannot be imported');
    }
    if (isIP(host)) {
      if (isPrivateOrReservedIp(host)) {
        throw new BadRequestException('Private IP addresses cannot be imported');
      }
      return parsed;
    }

    const records = await this.dnsLookup(host).catch(() => []);
    if (records.length === 0) {
      throw new BadRequestException(`Could not resolve DNS for "${host}"`);
    }
    for (const r of records) {
      if (isPrivateOrReservedIp(r.address)) {
        throw new BadRequestException('Target website resolves to a private or reserved IP address');
      }
    }
    return parsed;
  }

  async importWebsite(
    businessId: string,
    rawUrl: string,
    opts: { persist?: boolean } = {},
  ): Promise<ImportedWebsiteData> {
    let currentUrl = await this.assertSafePublicUrl(rawUrl);
    let response: Response | null = null;

    for (let hop = 0; hop < 3; hop += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        response = await this.fetchImpl(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'KEYFLOWOS-SiteLinker/1.0 (+https://keyflowos.com)',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        currentUrl = await this.assertSafePublicUrl(new URL(location, currentUrl).toString());
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      throw new BadRequestException(`Could not fetch website (HTTP ${response?.status ?? 'error'})`);
    }

    const rawText = (await response.text()).slice(0, MAX_HTML_BYTES);
    const extracted = extractWebsiteMetadataFromHtml(rawText, currentUrl.toString());

    const persist = opts.persist !== false;
    if (persist) {
      await this.brandSiteSetup.setupBrandKit(businessId, {
        website: currentUrl.toString(),
        ...(extracted.description ? { description: extracted.description } : {}),
        ...(extracted.themeColor ? { primaryColor: extracted.themeColor } : {}),
        ...(extracted.faviconUrl ? { faviconUrl: extracted.faviconUrl } : {}),
        ...(extracted.ogImage ? { logoUrl: extracted.ogImage } : {}),
        ...(Object.keys(extracted.socialLinks).length > 0 ? { socialLinks: extracted.socialLinks } : {}),
      });
    }

    return {
      url: rawUrl,
      finalUrl: currentUrl.toString(),
      ...extracted,
      persisted: persist,
    };
  }
}
