import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  calendarDateInZone,
  evaluateMembershipStanding,
  isCalendarDate,
  type MembershipStanding,
  type MembershipStandingResult,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { isMoneyCentsCurrency, MONEY_CENTS_CURRENCIES } from '../commerce/money';
import type {
  CreateAssociationMemberDto,
  CreateCommitteeDto,
  CreateCommitteeSeatDto,
  CreateMembershipPlanDto,
  UpdateAssociationMemberDto,
  UpdateCommitteeDto,
  UpdateCommitteeSeatDto,
  UpdateMembershipPlanDto,
} from './dto/membership.dto';

/** The platform actor of a request, as AuthMiddleware attaches it. */
export type MembershipActor = { id?: string; role?: string } | null | undefined;

type PlanRow = {
  id: string;
  tierCode: string;
  name: string;
  duesAmountMinor: bigint;
  currency: string;
  period: string;
  graceDays: number;
  votingEligible: boolean;
  creditsRequiredHundredths: number | null;
  cycleMonths: number | null;
  categoryMinimums: unknown;
  active: boolean;
};

type MemberRow = {
  id: string;
  contactId: string;
  planId: string;
  memberNumber: string | null;
  joinedOn: Date;
  paidThrough: Date | null;
  suspendedAt: Date | null;
  suspensionReason: string | null;
  cycleStartOn: Date | null;
  plan: { id: string; tierCode: string; name: string; graceDays: number; votingEligible: boolean };
  contact?: {
    displayName: string | null;
    firstName: string | null;
    lastName: string | null;
    companyName: string | null;
  } | null;
};

const PLAN_SELECT = {
  id: true,
  tierCode: true,
  name: true,
  duesAmountMinor: true,
  currency: true,
  period: true,
  graceDays: true,
  votingEligible: true,
  creditsRequiredHundredths: true,
  cycleMonths: true,
  categoryMinimums: true,
  active: true,
} as const;

const MEMBER_PLAN_SELECT = { id: true, tierCode: true, name: true, graceDays: true, votingEligible: true } as const;

const MEMBER_SELECT = {
  id: true,
  contactId: true,
  planId: true,
  memberNumber: true,
  joinedOn: true,
  paidThrough: true,
  suspendedAt: true,
  suspensionReason: true,
  cycleStartOn: true,
  plan: { select: MEMBER_PLAN_SELECT },
} as const;

const CONTACT_NAME_SELECT = { displayName: true, firstName: true, lastName: true, companyName: true } as const;

const MAX_CATEGORY_MINIMUMS = 20;
const CATEGORY_KEY = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,39}$/;

/**
 * The business's IANA time zone (Business.timezone), for reading "today" as its calendar date
 * (AC-8). A zone Intl does not know, or no row, reads as UTC rather than refusing the request.
 */
export async function businessTimeZone(prisma: PrismaService, businessId: string): Promise<string> {
  const row = await prisma.client.business.findUnique({ where: { id: businessId }, select: { timezone: true } });
  const zone = row?.timezone || 'UTC';
  try {
    calendarDateInZone(new Date(), zone);
    return zone;
  } catch {
    return 'UTC';
  }
}

export const DEFAULT_MEMBER_PAGE = 100;
export const MAX_MEMBER_PAGE = 200;

export interface MemberListQuery {
  standing?: MembershipStanding;
  limit?: number;
  cursor?: string;
}

/** YYYY-MM-DD minus whole days, as the Date a @db.Date filter compares with. */
function dayColumn(date: string, minusDays = 0): Date {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - minusDays);
  return d;
}

/**
 * The query filter for one standing on calendar date `today` (evaluateMembershipStanding's rule):
 * SUSPENDED = suspended; ACTIVE = paid through today or later; GRACE = paid through within the
 * plan's grace days before today; LAPSED = never paid or paid through before the grace window.
 */
/**
 * The member list's opaque keyset cursor: base64url of `<joinedOn YYYY-MM-DD>:<id>` of the last
 * row on the page (it stays inside the controller's [A-Za-z0-9_-]{1,64} check).
 */
export function encodeMemberListCursor(row: { joinedOn: Date; id: string }): string {
  return Buffer.from(`${row.joinedOn.toISOString().slice(0, 10)}:${row.id}`, 'utf8').toString('base64url');
}

/** Decodes encodeMemberListCursor's cursor; anything else is a 400, never a silent first page. */
export function decodeMemberListCursor(cursor: string): { joinedOn: Date; id: string } {
  const m = /^(\d{4}-\d{2}-\d{2}):([A-Za-z0-9_-]{1,40})$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!m || !isCalendarDate(m[1])) throw new BadRequestException('cursor is not a valid member list cursor');
  return { joinedOn: dayColumn(m[1]), id: m[2] };
}

export function standingWhere(
  standing: MembershipStanding,
  today: string,
  plans: ReadonlyArray<{ id: string; graceDays: number }>,
): Prisma.AssociationMemberWhereInput {
  const todayCol = dayColumn(today);
  switch (standing) {
    case 'SUSPENDED':
      return { suspendedAt: { not: null } };
    case 'ACTIVE':
      return { suspendedAt: null, paidThrough: { gte: todayCol } };
    case 'GRACE_PERIOD':
      return {
        suspendedAt: null,
        OR: plans.map((p) => ({ planId: p.id, paidThrough: { gte: dayColumn(today, p.graceDays), lt: todayCol } })),
      };
    case 'LAPSED':
      return {
        suspendedAt: null,
        OR: [
          { paidThrough: null },
          ...plans.map((p) => ({ planId: p.id, paidThrough: { lt: dayColumn(today, p.graceDays) } })),
        ],
      };
  }
}

/** A @db.Date column as YYYY-MM-DD (Prisma returns it at UTC midnight). */
function ymd(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** A validated YYYY-MM-DD as the Date Prisma writes to a @db.Date column. */
function dateColumn(value: string, field: string): Date {
  if (!isCalendarDate(value)) throw new BadRequestException(`${field} must be a real calendar date (YYYY-MM-DD)`);
  return new Date(`${value}T00:00:00.000Z`);
}

function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'P2002';
}

/** Category minimums: at most 20 short keys, each a non-negative integer number of hundredths. */
function checkCategoryMinimums(value: Record<string, number> | undefined): Record<string, number> | undefined {
  if (value === undefined) return undefined;
  const entries = Object.entries(value);
  if (entries.length > MAX_CATEGORY_MINIMUMS) {
    throw new BadRequestException(`categoryMinimums may name at most ${MAX_CATEGORY_MINIMUMS} categories`);
  }
  const out: Record<string, number> = {};
  for (const [key, hundredths] of entries) {
    if (!CATEGORY_KEY.test(key)) throw new BadRequestException('categoryMinimums keys must be short category names');
    if (typeof hundredths !== 'number' || !Number.isSafeInteger(hundredths) || hundredths < 0 || hundredths > 1_000_000) {
      throw new BadRequestException('categoryMinimums values must be whole hundredths from 0 to 1000000');
    }
    out[key] = hundredths;
  }
  return out;
}

/**
 * ATLAS-E4 (LC-D57d E4 part B, packet Claude-RSCH-20261217-E4-r2): the association membership
 * register on real rows — dues plans, members (who are Contacts), committees and seats.
 *
 * Standing is computed, never stored: evaluateMembershipStanding on the business's calendar date
 * (Business.timezone), so a member paid through D is ACTIVE and may vote on D (AC-8). A voting seat
 * needs a plan with voting and a member ACTIVE today (AC-10, 409 otherwise). Every free-text field
 * goes through the Non-PHI guard before it is written (AC-13; LC-D57c). Dues amounts are answered
 * only to a reader with revenue:read (AC-15); the controller decides that.
 */
@Injectable()
export class MembershipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhi: NonPhiBoundaryService,
  ) {}

  // ---------------------------------------------------------------------------
  // Shared helpers
  // ---------------------------------------------------------------------------

  /** Refuses (422) clinical content in a NON_PHI_PRACTICE workspace before anything is written. */
  private async guardText(businessId: string, payload: Record<string, unknown>, surface: string): Promise<void> {
    const mode = await this.nonPhi.resolveBusinessComplianceMode(this.prisma.client, businessId);
    this.nonPhi.assertPayloadAllowed(payload, mode, { businessId, surface });
  }

  private async businessCalendar(businessId: string): Promise<{ timeZone: string; currency: string; today: string }> {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId },
      select: { timezone: true, currency: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    let timeZone = business.timezone || 'UTC';
    let today: string;
    try {
      today = calendarDateInZone(new Date(), timeZone);
    } catch {
      // A stored zone Intl does not know: read the date in UTC rather than refuse every read.
      timeZone = 'UTC';
      today = calendarDateInZone(new Date(), timeZone);
    }
    return { timeZone, currency: business.currency, today };
  }

  private standingOf(member: MemberRow, today: string): MembershipStandingResult {
    return evaluateMembershipStanding(
      {
        memberId: member.id,
        tierCode: member.plan.tierCode,
        duesPaidThrough: ymd(member.paidThrough),
        suspended: member.suspendedAt !== null,
      },
      today,
      member.plan.graceDays,
    );
  }

  private presentPlan(plan: PlanRow, includeAmounts: boolean) {
    const base = {
      id: plan.id,
      tierCode: plan.tierCode,
      name: plan.name,
      period: plan.period,
      graceDays: plan.graceDays,
      votingEligible: plan.votingEligible,
      creditsRequiredHundredths: plan.creditsRequiredHundredths,
      cycleMonths: plan.cycleMonths,
      categoryMinimums: plan.categoryMinimums ?? null,
      active: plan.active,
    };
    if (!includeAmounts) return base;
    // Written only through the DTO's safe-integer bound, so Number() is exact.
    return { ...base, duesAmountMinor: Number(plan.duesAmountMinor), currency: plan.currency };
  }

  private presentMember(member: MemberRow, today: string) {
    const standing = this.standingOf(member, today);
    const c = member.contact;
    const displayName = c
      ? c.displayName ||
        [c.firstName, c.lastName].filter((p): p is string => !!p && p.trim() !== '').join(' ') ||
        c.companyName ||
        null
      : null;
    return {
      id: member.id,
      contactId: member.contactId,
      displayName,
      memberNumber: member.memberNumber,
      plan: member.plan,
      joinedOn: ymd(member.joinedOn),
      paidThrough: ymd(member.paidThrough),
      cycleStartOn: ymd(member.cycleStartOn),
      suspendedAt: member.suspendedAt ? member.suspendedAt.toISOString() : null,
      suspensionReason: member.suspensionReason,
      standing: standing.standing,
      daysRemaining: standing.daysRemaining,
      votingEligible: member.plan.votingEligible && standing.votingEligible,
      asOf: today,
    };
  }

  private async findPlan(businessId: string, planId: string): Promise<PlanRow> {
    const plan = await this.prisma.client.membershipPlan.findFirst({
      where: { id: planId, businessId, deletedAt: null },
      select: PLAN_SELECT,
    });
    if (!plan) throw new NotFoundException('Membership plan not found');
    return plan;
  }

  private async findMember(businessId: string, memberId: string): Promise<MemberRow> {
    const member = await this.prisma.client.associationMember.findFirst({
      where: { id: memberId, businessId, deletedAt: null },
      select: { ...MEMBER_SELECT, contact: { select: CONTACT_NAME_SELECT } },
    });
    if (!member) throw new NotFoundException('Member not found');
    return member;
  }

  // ---------------------------------------------------------------------------
  // Plans (dues amounts are revenue data)
  // ---------------------------------------------------------------------------

  async listPlans(businessId: string, includeAmounts: boolean) {
    const plans = await this.prisma.client.membershipPlan.findMany({
      where: { businessId, deletedAt: null },
      select: PLAN_SELECT,
      orderBy: { tierCode: 'asc' },
    });
    return { plans: plans.map((p) => this.presentPlan(p, includeAmounts)) };
  }

  /**
   * A platform SUPER_ADMIN who is not a member of the business stays refused on its revenue
   * writes, as invoice create refuses one (commerce.controller assertSuperAdminMayWriteRevenue).
   */
  async assertSuperAdminIsMember(businessId: string, actor: MembershipActor): Promise<void> {
    if (actor?.role !== 'SUPER_ADMIN') return;
    const membership = actor.id
      ? await this.prisma.client.membership.findUnique({
          where: { userId_businessId: { userId: actor.id, businessId } },
          select: { id: true },
        })
      : null;
    if (!membership) throw new ForbiddenException('Not authorized to change membership plans of this business');
  }

  async createPlan(businessId: string, dto: CreateMembershipPlanDto) {
    await this.guardText(
      businessId,
      { name: dto.name, tierCode: dto.tierCode, categoryMinimums: dto.categoryMinimums ?? null },
      'membership.plan',
    );
    const categoryMinimums = checkCategoryMinimums(dto.categoryMinimums);
    const { currency: businessCurrency } = await this.businessCalendar(businessId);
    const currency = dto.currency ?? businessCurrency;
    // Dues are stored in integer minor units, which money.ts defines for its 2-decimal currencies only (D-13).
    if (!isMoneyCentsCurrency(currency)) {
      throw new BadRequestException(`currency must be one of ${MONEY_CENTS_CURRENCIES.join(', ')}`);
    }
    try {
      const plan = await this.prisma.client.membershipPlan.create({
        data: {
          tierCode: dto.tierCode,
          name: dto.name.trim(),
          duesAmountMinor: BigInt(dto.duesAmountMinor),
          currency,
          period: dto.period,
          graceDays: dto.graceDays ?? 30,
          votingEligible: dto.votingEligible ?? true,
          creditsRequiredHundredths: dto.creditsRequiredHundredths ?? null,
          cycleMonths: dto.cycleMonths ?? null,
          ...(categoryMinimums ? { categoryMinimums } : {}),
          businessId,
        },
        select: PLAN_SELECT,
      });
      return this.presentPlan(plan, true);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('A plan with this tier code already exists');
      throw err;
    }
  }

  async updatePlan(businessId: string, planId: string, dto: UpdateMembershipPlanDto) {
    await this.findPlan(businessId, planId);
    if (dto.name !== undefined || dto.categoryMinimums !== undefined) {
      await this.guardText(
        businessId,
        { name: dto.name ?? null, categoryMinimums: dto.categoryMinimums ?? null },
        'membership.plan',
      );
    }
    const categoryMinimums = checkCategoryMinimums(dto.categoryMinimums);
    const plan = await this.prisma.client.membershipPlan.update({
      where: { id: planId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.duesAmountMinor !== undefined ? { duesAmountMinor: BigInt(dto.duesAmountMinor) } : {}),
        ...(dto.period !== undefined ? { period: dto.period } : {}),
        ...(dto.graceDays !== undefined ? { graceDays: dto.graceDays } : {}),
        ...(dto.votingEligible !== undefined ? { votingEligible: dto.votingEligible } : {}),
        ...(dto.creditsRequiredHundredths !== undefined ? { creditsRequiredHundredths: dto.creditsRequiredHundredths } : {}),
        ...(dto.cycleMonths !== undefined ? { cycleMonths: dto.cycleMonths } : {}),
        ...(categoryMinimums ? { categoryMinimums } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      select: PLAN_SELECT,
    });
    return this.presentPlan(plan, true);
  }

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  /**
   * One page of members, filtered and ordered in the query (never a silent cap): members whose
   * contact is soft-deleted are left out; `standing` is turned into date bounds per plan (its own
   * grace days) on the business's calendar date, so the filter and the page agree.
   */
  async listMembers(businessId: string, query: MemberListQuery = {}) {
    const { today } = await this.businessCalendar(businessId);
    const limit = query.limit ?? DEFAULT_MEMBER_PAGE;
    const where: Prisma.AssociationMemberWhereInput = {
      businessId,
      deletedAt: null,
      contact: { deletedAt: null },
    };
    if (query.standing) {
      const plans = await this.prisma.client.membershipPlan.findMany({
        where: { businessId },
        select: { id: true, graceDays: true },
      });
      Object.assign(where, standingWhere(query.standing, today, plans));
    }
    // FU-L-006 keyset paging (owner ruling 2026-12-22): the cursor carries the last row's
    // (joinedOn, id) and the next page starts strictly after it, so a member removed between
    // pages never ends the list early (Prisma's cursor+skip:1 answers [] then). Kept under AND
    // because the standing filter brings its own OR.
    const after = query.cursor ? decodeMemberListCursor(query.cursor) : null;
    const rows = await this.prisma.client.associationMember.findMany({
      where: after
        ? {
            AND: [
              where,
              { OR: [{ joinedOn: { gt: after.joinedOn } }, { joinedOn: after.joinedOn, id: { gt: after.id } }] },
            ],
          }
        : where,
      select: { ...MEMBER_SELECT, contact: { select: CONTACT_NAME_SELECT } },
      orderBy: [{ joinedOn: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      asOf: today,
      members: page.map((m) => this.presentMember(m, today)),
      nextCursor: rows.length > limit && page.length > 0 ? encodeMemberListCursor(page[page.length - 1]) : null,
    };
  }

  async getMember(businessId: string, memberId: string) {
    const { today } = await this.businessCalendar(businessId);
    return this.presentMember(await this.findMember(businessId, memberId), today);
  }

  async createMember(businessId: string, dto: CreateAssociationMemberDto) {
    if (dto.memberNumber !== undefined) {
      await this.guardText(businessId, { memberNumber: dto.memberNumber }, 'membership.member');
    }
    const contact = await this.prisma.client.contact.findFirst({
      where: { id: dto.contactId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');
    const plan = await this.findPlan(businessId, dto.planId);
    if (!plan.active) throw new ConflictException('This membership plan is not active');
    const { today } = await this.businessCalendar(businessId);
    try {
      const created = await this.prisma.client.associationMember.create({
        data: {
          contactId: dto.contactId,
          planId: dto.planId,
          memberNumber: dto.memberNumber?.trim() || null,
          joinedOn: dateColumn(dto.joinedOn, 'joinedOn'),
          paidThrough: dto.paidThrough !== undefined ? dateColumn(dto.paidThrough, 'paidThrough') : null,
          cycleStartOn: dto.cycleStartOn !== undefined ? dateColumn(dto.cycleStartOn, 'cycleStartOn') : null,
          businessId,
        },
        select: MEMBER_SELECT,
      });
      return this.presentMember(created, today);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('This contact is already a member, or the member number is taken');
      }
      throw err;
    }
  }

  async updateMember(businessId: string, memberId: string, dto: UpdateAssociationMemberDto) {
    await this.findMember(businessId, memberId);
    if (dto.memberNumber !== undefined) {
      await this.guardText(businessId, { memberNumber: dto.memberNumber }, 'membership.member');
    }
    if (dto.planId !== undefined) {
      const plan = await this.findPlan(businessId, dto.planId);
      if (!plan.active) throw new ConflictException('This membership plan is not active');
    }
    const { today } = await this.businessCalendar(businessId);
    try {
      const updated = await this.prisma.client.associationMember.update({
        where: { id: memberId },
        data: {
          ...(dto.planId !== undefined ? { planId: dto.planId } : {}),
          ...(dto.memberNumber !== undefined ? { memberNumber: dto.memberNumber.trim() || null } : {}),
          ...(dto.joinedOn !== undefined ? { joinedOn: dateColumn(dto.joinedOn, 'joinedOn') } : {}),
          ...(dto.paidThrough !== undefined ? { paidThrough: dateColumn(dto.paidThrough, 'paidThrough') } : {}),
          ...(dto.cycleStartOn !== undefined ? { cycleStartOn: dateColumn(dto.cycleStartOn, 'cycleStartOn') } : {}),
        },
        select: MEMBER_SELECT,
      });
      return this.presentMember(updated, today);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('This member number is taken');
      throw err;
    }
  }

  /**
   * Removes a member: the row and its committee seats are deleted (seats first, then the member;
   * the FK cascade would also take them). The contact and its invoices stay. Hard delete, so the
   * person's member number, dates and suspension reason do not linger and the contact may join again.
   */
  async removeMember(businessId: string, memberId: string) {
    await this.findMember(businessId, memberId);
    return this.prisma.client.$transaction(async (tx) => {
      const seats = await tx.committeeSeat.deleteMany({ where: { businessId, memberId } });
      const members = await tx.associationMember.deleteMany({ where: { businessId, id: memberId } });
      return { id: memberId, removed: members.count === 1, seatsRemoved: seats.count };
    });
  }

  async suspendMember(businessId: string, memberId: string, reason: string) {
    await this.findMember(businessId, memberId);
    await this.guardText(businessId, { suspensionReason: reason }, 'membership.suspension');
    const { today } = await this.businessCalendar(businessId);
    const updated = await this.prisma.client.associationMember.update({
      where: { id: memberId },
      data: { suspendedAt: new Date(), suspensionReason: reason.trim() },
      select: MEMBER_SELECT,
    });
    return this.presentMember(updated, today);
  }

  async reinstateMember(businessId: string, memberId: string) {
    await this.findMember(businessId, memberId);
    const { today } = await this.businessCalendar(businessId);
    const updated = await this.prisma.client.associationMember.update({
      where: { id: memberId },
      data: { suspendedAt: null, suspensionReason: null },
      select: MEMBER_SELECT,
    });
    return this.presentMember(updated, today);
  }

  // ---------------------------------------------------------------------------
  // Committees and seats
  // ---------------------------------------------------------------------------

  async listCommittees(businessId: string) {
    const committees = await this.prisma.client.committee.findMany({
      where: { businessId, deletedAt: null },
      select: { id: true, name: true, description: true, active: true },
      orderBy: { name: 'asc' },
    });
    return { committees };
  }

  async createCommittee(businessId: string, dto: CreateCommitteeDto) {
    await this.guardText(businessId, { name: dto.name, description: dto.description ?? null }, 'membership.committee');
    return this.prisma.client.committee.create({
      data: { name: dto.name.trim(), description: dto.description?.trim() || null, businessId },
      select: { id: true, name: true, description: true, active: true },
    });
  }

  async updateCommittee(businessId: string, committeeId: string, dto: UpdateCommitteeDto) {
    await this.findCommittee(businessId, committeeId);
    await this.guardText(
      businessId,
      { name: dto.name ?? null, description: dto.description ?? null },
      'membership.committee',
    );
    return this.prisma.client.committee.update({
      where: { id: committeeId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      select: { id: true, name: true, description: true, active: true },
    });
  }

  private async findCommittee(businessId: string, committeeId: string) {
    const committee = await this.prisma.client.committee.findFirst({
      where: { id: committeeId, businessId, deletedAt: null },
      select: { id: true, active: true },
    });
    if (!committee) throw new NotFoundException('Committee not found');
    return committee;
  }

  async listSeats(businessId: string, committeeId: string) {
    await this.findCommittee(businessId, committeeId);
    const { today } = await this.businessCalendar(businessId);
    const seats = await this.prisma.client.committeeSeat.findMany({
      where: { businessId, committeeId, deletedAt: null },
      select: {
        id: true,
        role: true,
        votingSeat: true,
        fromOn: true,
        toOn: true,
        member: { select: { ...MEMBER_SELECT, contact: { select: CONTACT_NAME_SELECT } } },
      },
      orderBy: { fromOn: 'asc' },
    });
    return {
      asOf: today,
      seats: seats.map((s) => {
        const member = this.presentMember(s.member, today);
        return {
          id: s.id,
          role: s.role,
          votingSeat: s.votingSeat,
          fromOn: ymd(s.fromOn),
          toOn: ymd(s.toOn),
          member,
          // Standing changes never delete a seat; the list shows a voting seat that is not eligible today.
          notEligible: s.votingSeat && !member.votingEligible,
        };
      }),
    };
  }

  /** AC-10: a voting seat needs a plan with voting and a member ACTIVE on the business's date. */
  private assertVotingSeatAllowed(member: MemberRow, today: string): void {
    if (!member.plan.votingEligible) {
      throw new ConflictException("This member's plan does not allow a voting seat");
    }
    const standing = this.standingOf(member, today);
    if (standing.standing !== 'ACTIVE') {
      throw new ConflictException(`A voting seat needs a member in good standing (this member is ${standing.standing})`);
    }
  }

  async addSeat(businessId: string, committeeId: string, dto: CreateCommitteeSeatDto) {
    const committee = await this.findCommittee(businessId, committeeId);
    if (!committee.active) throw new ConflictException('This committee is not active');
    const member = await this.findMember(businessId, dto.memberId);
    const { today } = await this.businessCalendar(businessId);
    const fromOn = dateColumn(dto.fromOn, 'fromOn');
    const toOn = dto.toOn !== undefined ? dateColumn(dto.toOn, 'toOn') : null;
    if (toOn && toOn.getTime() < fromOn.getTime()) throw new BadRequestException('toOn must not be before fromOn');
    const votingSeat = dto.votingSeat ?? false;
    if (votingSeat) this.assertVotingSeatAllowed(member, today);
    // One open seat per member and committee: refuse a seat that overlaps one the member holds.
    const overlapping = await this.prisma.client.committeeSeat.findFirst({
      where: {
        businessId,
        committeeId,
        memberId: dto.memberId,
        deletedAt: null,
        OR: [{ toOn: null }, { toOn: { gte: fromOn } }],
        ...(toOn ? { fromOn: { lte: toOn } } : {}),
      },
      select: { id: true },
    });
    if (overlapping) throw new ConflictException('This member already holds a seat on this committee for these dates');
    const seat = await this.prisma.client.committeeSeat.create({
      data: { committeeId, memberId: dto.memberId, role: dto.role, votingSeat, fromOn, toOn, businessId },
      select: { id: true, role: true, votingSeat: true, fromOn: true, toOn: true, memberId: true, committeeId: true },
    });
    return { ...seat, fromOn: ymd(seat.fromOn), toOn: ymd(seat.toOn) };
  }

  async updateSeat(businessId: string, committeeId: string, seatId: string, dto: UpdateCommitteeSeatDto) {
    await this.findCommittee(businessId, committeeId);
    const seat = await this.prisma.client.committeeSeat.findFirst({
      where: { id: seatId, businessId, committeeId, deletedAt: null },
      select: { id: true, memberId: true, votingSeat: true, fromOn: true },
    });
    if (!seat) throw new NotFoundException('Seat not found');
    if (dto.votingSeat === true && !seat.votingSeat) {
      const member = await this.findMember(businessId, seat.memberId);
      const { today } = await this.businessCalendar(businessId);
      this.assertVotingSeatAllowed(member, today);
    }
    const toOn = dto.toOn !== undefined ? dateColumn(dto.toOn, 'toOn') : undefined;
    if (toOn && toOn.getTime() < seat.fromOn.getTime()) throw new BadRequestException('toOn must not be before fromOn');
    const updated = await this.prisma.client.committeeSeat.update({
      where: { id: seatId },
      data: {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.votingSeat !== undefined ? { votingSeat: dto.votingSeat } : {}),
        ...(toOn !== undefined ? { toOn } : {}),
      },
      select: { id: true, role: true, votingSeat: true, fromOn: true, toOn: true, memberId: true, committeeId: true },
    });
    return { ...updated, fromOn: ymd(updated.fromOn), toOn: ymd(updated.toOn) };
  }
}
