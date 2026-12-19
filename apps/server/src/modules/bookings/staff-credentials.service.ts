import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  evaluateStaffCredentials,
  localDayNumber,
  normalizeCapabilityCode,
  type CredentialStatus,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { CatalogService } from '../catalog/catalog.service';
import type {
  CreateStaffCredentialDto,
  SetServiceRequiredCredentialsDto,
  UpdateStaffCredentialDto,
} from './dto/staff-credential.dto';

const MS_PER_DAY = 86_400_000;
export const DEFAULT_EXPIRING_DAYS = 30;
export const MAX_EXPIRING_DAYS = 365;

type CredentialRow = {
  id: string;
  staffMemberId: string;
  code: string;
  label: string;
  issuedOn: Date | null;
  expiresOn: Date | null;
  verifiedAt: Date | null;
  verifiedByUserId: string | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const CREDENTIAL_SELECT = {
  id: true,
  staffMemberId: true,
  code: true,
  label: true,
  issuedOn: true,
  expiresOn: true,
  verifiedAt: true,
  verifiedByUserId: true,
  revokedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface StaffCredentialView {
  id: string;
  staffMemberId: string;
  code: string;
  label: string;
  issuedOn: string | null;
  expiresOn: string | null;
  verified: boolean;
  verifiedAt: Date | null;
  verifiedByUserId: string | null;
  revoked: boolean;
  /** The gate's answer for this record alone, today, in the business time zone. */
  status: CredentialStatus | 'REVOKED';
  daysUntilExpiry: number | null;
  updatedAt: Date;
}

/** `YYYY-MM-DD` of a DATE column value (Prisma hands DATE back as UTC midnight). */
function dateOnly(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** A `YYYY-MM-DD` that names a real day, as a UTC-midnight Date for a DATE column. */
function parseCalendarDate(field: string, value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new BadRequestException(`${field} must be a date (YYYY-MM-DD)`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
    throw new BadRequestException(`${field} is not a real calendar date`);
  }
  return date;
}

/**
 * ATLAS-E3 (LC-D57d E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS): staff credentials as rows, and the
 * credential codes a service requires. The booking gate itself is BookingsService.assertSlotFree.
 *
 * Horizontal: codes are data the owner types (or a pack suggests); no industry or tenant name is
 * in this file. Every write is scoped by the route's businessId, checked against a live staff
 * member or service of that business, and passes the Non-PHI guard in NON_PHI_PRACTICE workspaces
 * (labels are free text). Owner answers: OQ4 = A (no licence number or scan), OQ5 = A (the
 * owner/admin who saves a record may verify it, themselves included; who and when is stored),
 * OQ8 = A (service requirements need team:write, enforced on the route).
 */
@Injectable()
export class StaffCredentialsService {
  private readonly nonPhiBoundary = new NonPhiBoundaryService();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  async list(businessId: string, staffId: string): Promise<StaffCredentialView[]> {
    await this.assertStaffMember(businessId, staffId);
    const rows = await this.prisma.client.staffCredential.findMany({
      where: { businessId, staffMemberId: staffId, deletedAt: null },
      select: CREDENTIAL_SELECT,
      orderBy: [{ code: 'asc' }, { expiresOn: 'desc' }],
    });
    const zone = await this.businessZone(businessId);
    const now = new Date();
    return rows.map((r) => this.view(r, now, zone));
  }

  async create(
    businessId: string,
    staffId: string,
    dto: CreateStaffCredentialDto,
    actorUserId: string | undefined,
  ): Promise<StaffCredentialView> {
    await this.assertStaffMember(businessId, staffId);
    const code = normalizeCapabilityCode(dto.code);
    const label = dto.label.trim();
    if (!code) throw new BadRequestException('code is required');
    if (!label) throw new BadRequestException('label is required');
    const issuedOn = dto.issuedOn ? parseCalendarDate('issuedOn', dto.issuedOn) : null;
    const expiresOn = dto.expiresOn ? parseCalendarDate('expiresOn', dto.expiresOn) : null;
    this.assertDateOrder(issuedOn, expiresOn);
    await this.assertNonPhi(businessId, { code, label });
    const verified = dto.verified ?? true;
    const row = await this.prisma.client.staffCredential.create({
      data: {
        businessId,
        staffMemberId: staffId,
        code,
        label,
        issuedOn,
        expiresOn,
        verifiedAt: verified ? new Date() : null,
        verifiedByUserId: verified ? (actorUserId ?? null) : null,
      },
      select: CREDENTIAL_SELECT,
    });
    return this.view(row, new Date(), await this.businessZone(businessId));
  }

  async update(
    businessId: string,
    staffId: string,
    credentialId: string,
    dto: UpdateStaffCredentialDto,
    actorUserId: string | undefined,
  ): Promise<StaffCredentialView> {
    const existing = await this.findCredential(businessId, staffId, credentialId);
    const data: {
      label?: string;
      issuedOn?: Date | null;
      expiresOn?: Date | null;
      verifiedAt?: Date | null;
      verifiedByUserId?: string | null;
      revokedAt?: Date | null;
    } = {};
    if (dto.label !== undefined) {
      const label = dto.label.trim();
      if (!label) throw new BadRequestException('label is required');
      await this.assertNonPhi(businessId, { code: existing.code, label });
      data.label = label;
    }
    if (dto.issuedOn !== undefined) data.issuedOn = dto.issuedOn ? parseCalendarDate('issuedOn', dto.issuedOn) : null;
    if (dto.expiresOn !== undefined) data.expiresOn = dto.expiresOn ? parseCalendarDate('expiresOn', dto.expiresOn) : null;
    this.assertDateOrder(
      data.issuedOn !== undefined ? data.issuedOn : existing.issuedOn,
      data.expiresOn !== undefined ? data.expiresOn : existing.expiresOn,
    );
    if (dto.verified !== undefined) {
      data.verifiedAt = dto.verified ? new Date() : null;
      data.verifiedByUserId = dto.verified ? (actorUserId ?? null) : null;
    }
    if (dto.revoked !== undefined) data.revokedAt = dto.revoked ? new Date() : null;
    const row = await this.prisma.client.staffCredential.update({
      where: { id: existing.id, businessId },
      data,
      select: CREDENTIAL_SELECT,
    });
    return this.view(row, new Date(), await this.businessZone(businessId));
  }

  /** Soft delete: the row stays for the audit trail and stops counting at once. */
  async remove(businessId: string, staffId: string, credentialId: string): Promise<{ id: string; deleted: true }> {
    const existing = await this.findCredential(businessId, staffId, credentialId);
    await this.prisma.client.staffCredential.update({
      where: { id: existing.id, businessId },
      data: { deletedAt: new Date() },
    });
    return { id: existing.id, deleted: true };
  }

  /**
   * Credentials that expire within `days` local days, or already have (owner/admin list for the
   * dashboard and reminders). Revoked and deleted records are left out.
   */
  async listExpiring(businessId: string, days: number = DEFAULT_EXPIRING_DAYS) {
    if (!Number.isInteger(days) || days < 0 || days > MAX_EXPIRING_DAYS) {
      throw new BadRequestException(`days must be an integer between 0 and ${MAX_EXPIRING_DAYS}`);
    }
    const zone = await this.businessZone(businessId);
    const now = new Date();
    const cutoff = new Date((localDayNumber(now, zone) + days) * MS_PER_DAY);
    const rows = await this.prisma.client.staffCredential.findMany({
      where: {
        businessId,
        deletedAt: null,
        revokedAt: null,
        expiresOn: { not: null, lte: cutoff },
        staffMember: { businessId, deletedAt: null },
      },
      select: { ...CREDENTIAL_SELECT, staffMember: { select: { id: true, name: true } } },
      orderBy: [{ expiresOn: 'asc' }, { code: 'asc' }],
    });
    return {
      days,
      count: rows.length,
      credentials: rows.map((r) => ({ ...this.view(r, now, zone), staffName: r.staffMember.name })),
    };
  }

  /**
   * The credential codes every booking of a service needs (AC17: team:write on the route). Each
   * code must already be held by some staff member of this business, so a typo cannot silently
   * block every booking of the service. An empty list removes the gate.
   */
  async setServiceRequirements(businessId: string, serviceId: string, dto: SetServiceRequiredCredentialsDto) {
    const service = await this.prisma.client.service.findFirst({
      where: { id: serviceId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!service) throw new NotFoundException('Service not found');
    const codes = [...new Set(dto.requiredCredentialCodes.map(normalizeCapabilityCode).filter((c) => c.length > 0))].sort();
    if (codes.length > 0) {
      const known = await this.prisma.client.staffCredential.findMany({
        where: { businessId, code: { in: codes }, deletedAt: null },
        select: { code: true },
        distinct: ['code'],
      });
      const knownCodes = new Set(known.map((k) => k.code));
      const unknown = codes.filter((c) => !knownCodes.has(c));
      if (unknown.length > 0) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'UNKNOWN_CREDENTIAL_CODE',
          message: 'Add these credentials to a staff member before a service can require them.',
          unknownCodes: unknown,
        });
      }
    }
    // The Service write itself belongs to the Catalog module (catalog.boundary.spec.ts).
    const updated = await this.catalog.setServiceRequiredQualificationCodes(businessId, service.id, codes);
    return { id: updated.id, requiredCredentialCodes: updated.requiredQualificationCodes };
  }

  private view(row: CredentialRow, now: Date, zone: string | undefined): StaffCredentialView {
    const verified = row.verifiedAt !== null;
    let status: StaffCredentialView['status'] = 'REVOKED';
    let daysUntilExpiry: number | null = null;
    if (row.revokedAt === null) {
      const check = evaluateStaffCredentials(
        row.staffMemberId,
        [{ staffId: row.staffMemberId, credentialCode: row.code, expiresAt: row.expiresOn, verified }],
        [row.code],
        now,
        DEFAULT_EXPIRING_DAYS,
        zone,
      ).checks[0];
      status = check.status;
      daysUntilExpiry = check.daysUntilExpiry;
    }
    return {
      id: row.id,
      staffMemberId: row.staffMemberId,
      code: row.code,
      label: row.label,
      issuedOn: dateOnly(row.issuedOn),
      expiresOn: dateOnly(row.expiresOn),
      verified,
      verifiedAt: row.verifiedAt,
      verifiedByUserId: row.verifiedByUserId,
      revoked: row.revokedAt !== null,
      status,
      daysUntilExpiry,
      updatedAt: row.updatedAt,
    };
  }

  private assertDateOrder(issuedOn: Date | null, expiresOn: Date | null): void {
    if (issuedOn && expiresOn && expiresOn.getTime() < issuedOn.getTime()) {
      throw new BadRequestException('expiresOn cannot be before issuedOn');
    }
  }

  private async assertStaffMember(businessId: string, staffId: string): Promise<void> {
    const staff = await this.prisma.client.staffMember.findFirst({
      where: { id: staffId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!staff) throw new NotFoundException('Staff member not found');
  }

  private async findCredential(businessId: string, staffId: string, credentialId: string): Promise<CredentialRow> {
    const row = await this.prisma.client.staffCredential.findFirst({
      where: { id: credentialId, businessId, staffMemberId: staffId, deletedAt: null },
      select: CREDENTIAL_SELECT,
    });
    if (!row) throw new NotFoundException('Credential not found');
    return row;
  }

  /** AC11: labels are free text, so a NON_PHI_PRACTICE workspace refuses clinical words (422). */
  private async assertNonPhi(businessId: string, payload: { code: string; label: string }): Promise<void> {
    const mode = await this.nonPhiBoundary.resolveBusinessComplianceMode(this.prisma.client, businessId);
    this.nonPhiBoundary.assertPayloadAllowed(payload, mode, { businessId, surface: 'staff_credentials' });
  }

  /** Business.timezone when this runtime can read it, else UTC (undefined). */
  private async businessZone(businessId: string): Promise<string | undefined> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { timezone: true },
    });
    const zone = business?.timezone;
    if (!zone) return undefined;
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone ? zone : undefined;
    } catch {
      return undefined;
    }
  }
}
