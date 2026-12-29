import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as dns from 'dns/promises';
import type { Prisma } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';

export interface DnsResolverLike {
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveCname(hostname: string): Promise<string[]>;
}

export interface CustomDomainRecord {
  domain: string;
  verificationToken: string;
  txtRecordName: string;
  txtRecordValue: string;
  cnameName: string;
  cnameTarget: string;
  status: 'pending' | 'verified' | 'error';
  verifiedAt?: string | null;
  lastCheckedAt?: string | null;
  lastError?: string | null;
}

const DOMAIN_FQDN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const FORBIDDEN_DOMAIN_SUFFIXES = [
  'localhost',
  'local',
  'internal',
  'invalid',
  'test',
  'keyflowos.com',
  'ts.net',
];

export function normalizeCustomDomain(raw: string): string {
  let cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith('https://')) cleaned = cleaned.slice(8);
  else if (cleaned.startsWith('http://')) cleaned = cleaned.slice(7);
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx >= 0) cleaned = cleaned.slice(0, slashIdx);
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx >= 0) cleaned = cleaned.slice(0, colonIdx);
  while (cleaned.endsWith('.')) cleaned = cleaned.slice(0, -1);

  if (!DOMAIN_FQDN_RE.test(cleaned)) {
    throw new BadRequestException('Enter a valid domain or subdomain (e.g. shop.yourdomain.com or yourdomain.com)');
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(cleaned)) {
    throw new BadRequestException('IP addresses cannot be linked as custom domains');
  }
  for (const suffix of FORBIDDEN_DOMAIN_SUFFIXES) {
    if (cleaned === suffix || cleaned.endsWith(`.${suffix}`)) {
      throw new BadRequestException(`Domain suffix "${suffix}" is reserved and cannot be used as a custom domain`);
    }
  }
  return cleaned;
}

function getCnameTarget(): string {
  return (process.env.CUSTOM_DOMAIN_CNAME_TARGET || 'custom.keyflowos.com').trim().toLowerCase().replace(/\.+$/, '');
}

function computeCnameHostLabel(domain: string): string {
  const parts = domain.split('.');
  if (parts.length <= 2) return '@';
  return parts.slice(0, -2).join('.');
}

@Injectable()
export class CustomDomainService {
  private readonly dnsResolver: DnsResolverLike;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() dnsResolver?: DnsResolverLike,
  ) {
    this.dnsResolver = dnsResolver ?? dns;
  }

  async getDomainStatus(businessId: string): Promise<CustomDomainRecord | null> {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { metaData: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    const sf = ((business.metaData as Record<string, unknown> | null)?.storefront as Record<string, unknown> | null) ?? {};
    const rec = sf.customDomainConfig as CustomDomainRecord | undefined;
    return rec ?? null;
  }

  async connectDomain(businessId: string, rawDomain: string): Promise<CustomDomainRecord> {
    const domain = normalizeCustomDomain(rawDomain);
    const cnameTarget = getCnameTarget();

    // Ensure no other active business has claimed this exact custom domain.
    const existingOwners = await this.prisma.client.business.findMany({
      where: { id: { not: businessId }, deletedAt: null },
      select: { id: true, metaData: true },
    });
    for (const row of existingOwners) {
      const sf = ((row.metaData as Record<string, unknown> | null)?.storefront as Record<string, unknown> | null) ?? {};
      const claimed =
        ((sf.customDomainConfig as CustomDomainRecord | undefined)?.domain ||
          (typeof sf.customDomain === 'string' ? sf.customDomain : ''))
          .trim()
          .toLowerCase();
      if (claimed === domain) {
        throw new ConflictException(`Domain "${domain}" is already linked to another workspace`);
      }
    }

    return this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessMeta(tx, businessId, { live: true });
      if (!locked) throw new NotFoundException('Business not found');

      const meta = (locked.metaData as Record<string, unknown> | null) ?? {};
      const sf = (meta.storefront as Record<string, unknown> | null) ?? {};
      const prev = sf.customDomainConfig as CustomDomainRecord | undefined;

      const sameDomain = prev?.domain === domain;
      const token = sameDomain && prev.verificationToken ? prev.verificationToken : randomBytes(16).toString('hex');
      const record: CustomDomainRecord = {
        domain,
        verificationToken: token,
        txtRecordName: `_keyflow-verify.${domain}`,
        txtRecordValue: `keyflow-verify=${token}`,
        cnameName: computeCnameHostLabel(domain),
        cnameTarget,
        status: sameDomain && prev.status === 'verified' ? 'verified' : 'pending',
        verifiedAt: sameDomain ? (prev.verifiedAt ?? null) : null,
        lastCheckedAt: sameDomain ? (prev.lastCheckedAt ?? null) : null,
        lastError: null,
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...meta,
            storefront: {
              ...sf,
              customDomain: domain,
              customDomainConfig: record,
            },
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return record;
    });
  }

  async verifyDomain(businessId: string): Promise<CustomDomainRecord> {
    const current = await this.getDomainStatus(businessId);
    if (!current?.domain) {
      throw new BadRequestException('No custom domain is configured for this workspace yet');
    }

    let txtMatched = false;
    let cnameMatched = false;
    const errors: string[] = [];

    try {
      const txtRows = await this.dnsResolver.resolveTxt(current.txtRecordName);
      const flattened = txtRows.map((chunks) => chunks.join('').trim());
      txtMatched = flattened.includes(current.txtRecordValue);
      if (!txtMatched) {
        errors.push(`TXT record at ${current.txtRecordName} does not contain ${current.txtRecordValue}`);
      }
    } catch {
      errors.push(`No TXT verification record found at ${current.txtRecordName}`);
    }

    try {
      const cnames = await this.dnsResolver.resolveCname(current.domain);
      const expected = current.cnameTarget.toLowerCase().replace(/\.+$/, '');
      cnameMatched = cnames.some((c) => c.trim().toLowerCase().replace(/\.+$/, '') === expected);
      if (!cnameMatched) {
        errors.push(`CNAME for ${current.domain} does not point to ${expected}`);
      }
    } catch {
      errors.push(`No CNAME record found for ${current.domain} pointing to ${current.cnameTarget}`);
    }

    const verified = txtMatched || cnameMatched;
    const nowIso = new Date().toISOString();

    return this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessMeta(tx, businessId, { live: true });
      if (!locked) throw new NotFoundException('Business not found');

      const meta = (locked.metaData as Record<string, unknown> | null) ?? {};
      const sf = (meta.storefront as Record<string, unknown> | null) ?? {};
      const updatedRecord: CustomDomainRecord = {
        ...current,
        status: verified ? 'verified' : 'pending',
        verifiedAt: verified ? (current.verifiedAt ?? nowIso) : null,
        lastCheckedAt: nowIso,
        lastError: verified ? null : errors.join('; '),
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...meta,
            storefront: {
              ...sf,
              customDomain: updatedRecord.domain,
              customDomainConfig: updatedRecord,
            },
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return updatedRecord;
    });
  }

  async removeDomain(businessId: string): Promise<{ removed: boolean }> {
    return this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessMeta(tx, businessId, { live: true });
      if (!locked) throw new NotFoundException('Business not found');

      const meta = (locked.metaData as Record<string, unknown> | null) ?? {};
      const sf = { ...((meta.storefront as Record<string, unknown> | null) ?? {}) };
      delete sf.customDomain;
      delete sf.customDomainConfig;

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: { ...meta, storefront: sf } as unknown as Prisma.InputJsonValue,
        },
      });
      return { removed: true };
    });
  }

  /**
   * Resolves a verified custom domain host to its published business slug.
   * Used by Next.js Edge Middleware (Host-header rewrite) and Caddy `on_demand` TLS ask.
   */
  async resolveVerifiedHost(rawHost: string): Promise<{ businessId: string; slug: string; domain: string } | null> {
    let domain: string;
    try {
      domain = normalizeCustomDomain(rawHost);
    } catch {
      return null;
    }

    const candidates = await this.prisma.client.business.findMany({
      where: { deletedAt: null, storeEnabled: true, slug: { not: null } },
      select: { id: true, slug: true, metaData: true },
    });

    for (const biz of candidates) {
      const sf = ((biz.metaData as Record<string, unknown> | null)?.storefront as Record<string, unknown> | null) ?? {};
      const rec = sf.customDomainConfig as CustomDomainRecord | undefined;
      if (rec?.domain === domain && rec.status === 'verified' && biz.slug) {
        return { businessId: biz.id, slug: biz.slug, domain };
      }
    }
    return null;
  }
}
