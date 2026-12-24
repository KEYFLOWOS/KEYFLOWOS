import { NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { CreateAssignmentDto } from '../dto/create-assignment.dto';
import { UpdateAssignmentDto } from '../dto/update-assignment.dto';
import { CreateDelegationRuleDto } from '../dto/create-delegation-rule.dto';
import { UpdateDelegationRuleDto } from '../dto/update-delegation-rule.dto';
import { normalizePhone } from '../../crm/crm-duplicate.util';
import { HOLDER_ACCOUNT, holderMembershipHere, membersByPhone } from '../position-holders';
import { REFUSED_MEMBER_PHONE, copyOf, holdsCopy, touchesAuthority, type AuthorityEnvelope, type MembershipCopy, type JobRoleGrant } from '../structure.service';

export interface StructureAssignmentsHost {
  readonly prisma: PrismaService;
  requireRequester(requesterId: string | undefined): string;
  membersByPhone(businessId: string, phone: string): ReturnType<typeof membersByPhone>;
  assertAssignmentRefs(businessId: string, refs: {
      membershipId?: string;
      userId?: string;
      orgUnitId?: string;
      jobRoleId?: string | null;
      reportsToId?: string | null;
    }): Promise<void>;
  grantBound(businessId: string, requesterId: string): Promise<AuthorityEnvelope | null>;
  jobRoleOf(businessId: string, jobRoleId: string): Promise<JobRoleGrant>;
  vocabularyCopy(role: JobRoleGrant): MembershipCopy;
  assertMayGrantJobRole(bound: AuthorityEnvelope | null, role: JobRoleGrant): Promise<void>;
  targetOf(businessId: string, membershipId: string): Promise<AuthorityEnvelope | null>;
  assertMayChangePosition(bound: AuthorityEnvelope | null, position: { holder: AuthorityEnvelope | null; jobRole: JobRoleGrant | null }): Promise<void>;
  assertMayCopy(bound: AuthorityEnvelope | null, target: AuthorityEnvelope | null, copy: MembershipCopy): Promise<MembershipCopy | null>;
  writeCopy(businessId: string, requesterId: string, membershipId: string, copy: MembershipCopy, source: { reason: 'assigned' | 'position_ended' | 'position_deleted' | 'job_role_deleted'; assignmentId?: string; jobRoleId?: string | null }): Promise<void>;
  holderMembershipHere(businessId: string, assignment: Parameters<typeof holderMembershipHere>[2]): ReturnType<typeof holderMembershipHere>;
  getAssignment(businessId: string, id: string): ReturnType<StructureAssignmentsDelegate['getAssignment']>;
  recomputedCopy(businessId: string, membershipId: string, without: { assignmentId?: string; jobRoleId?: string }): Promise<MembershipCopy>;
  assertActiveAssignment(businessId: string, id: string, label: string): Promise<void>;
  getDelegationRule(businessId: string, id: string): ReturnType<StructureAssignmentsDelegate['getDelegationRule']>;
}

export class StructureAssignmentsDelegate {
  constructor(private readonly host: StructureAssignmentsHost) {}

  /**
   * The people directory: everyone who works here, in one shape.
   *
   * There are two distinct concepts of "person" in this schema and neither one
   * is the whole answer:
   *
   *   Membership  — a real account. Has a User, a login, an access level and an
   *                 approval tier. This is who can be TOLD to do something.
   *   StaffMember — a bookable resource. Has skills, weekly hours, services and
   *                 a calendar, and NO userId at all. This is who appears on a
   *                 booking.
   *
   * A hairdresser is usually the second and often not the first. Listing only
   * memberships would answer "who works here" with the office manager; listing
   * only staff would omit the owner. Both are returned, tagged with `kind`, and
   * a caller that needs to act on a person needs that tag to know which id
   * space it is in.
   *
   * Projected field by field, never spread. Two things are deliberately absent:
   *
   *   hourlyRate       — pay data. Chat cannot establish whether the person
   *                      asking is entitled to see a colleague's rate, and
   *                      Membership.role is an access level rather than an
   *                      answer to that question.
   *   permissionScopes — the raw permission blob, which is security
   *                      configuration and not something a model should be
   *                      reasoning about or repeating.
   */
  async listPeople(
    businessId: string,
    // KEY-TOOL-DOMAIN-HIDE (review SEC-V61-3): false leaves out the org structure (job role, unit, reporting line),
    // which is a hidden module's rows; the KEY people_list tool passes the business's sight of that module.
    opts: { search?: string; limit?: number; includeStructure?: boolean } = {},
  ) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const includeStructure = opts.includeStructure !== false;

    const [memberships, staff] = await Promise.all([
      this.host.prisma.client.membership.findMany({
        where: { businessId },
        select: {
          id: true,
          role: true,
          maxApprovalTier: true,
          dailyCapacityHours: true,
          skills: { select: { name: true } },
          user: { select: { id: true, name: true, firstName: true, lastName: true, email: true } },
          orgAssignments: {
            // businessId as well as the membership scope. Assignments created
            // before assertAssignmentRefs existed could name a membership in
            // another business, so nesting under a scoped membership is not on
            // its own proof that the assignment belongs here.
            where: { businessId, endedAt: null },
            orderBy: { isPrimary: 'desc' },
            // No assignment is read at all when the structure is left out, so every field below is null and the
            // search cannot match on it.
            take: includeStructure ? 1 : 0,
            select: {
              orgUnit: { select: { name: true, type: true } },
              jobRole: { select: { name: true, level: true } },
              reportsTo: {
                select: {
                  membership: { select: { user: { select: { name: true, email: true } } } },
                },
              },
            },
          },
        },
        take: 200,
      }),
      this.host.prisma.client.staffMember.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true,
          name: true,
          maxHoursPerWeek: true,
          skills: { select: { name: true } },
        },
        take: 200,
      }),
    ]);

    const people = [
      ...memberships.map((m) => {
        const assignment = m.orgAssignments[0];
        const reportsToUser = assignment?.reportsTo?.membership?.user;
        return {
          id: m.user.id,
          kind: 'account' as const,
          name:
            m.user.name ||
            [m.user.firstName, m.user.lastName].filter(Boolean).join(' ') ||
            m.user.email ||
            m.user.id,
          email: m.user.email ?? null,
          accessLevel: m.role,
          approvalTier: m.maxApprovalTier,
          jobRole: assignment?.jobRole?.name ?? null,
          jobRoleLevel: assignment?.jobRole?.level ?? null,
          orgUnit: assignment?.orgUnit?.name ?? null,
          orgUnitType: assignment?.orgUnit?.type ?? null,
          reportsTo: reportsToUser?.name ?? reportsToUser?.email ?? null,
          weeklyCapacityHours: m.dailyCapacityHours != null ? m.dailyCapacityHours * 5 : null,
          skills: m.skills.map((s) => s.name),
        };
      }),
      ...staff.map((s) => ({
        id: s.id,
        kind: 'staff' as const,
        name: s.name,
        email: null,
        accessLevel: null,
        approvalTier: null,
        jobRole: null,
        jobRoleLevel: null,
        orgUnit: null,
        orgUnitType: null,
        reportsTo: null,
        weeklyCapacityHours: s.maxHoursPerWeek ?? null,
        skills: s.skills.map((sk) => sk.name),
      })),
    ];

    const needle = opts.search?.trim().toLowerCase();
    const filtered = needle
      ? people.filter((p) =>
          [p.name, p.email, p.jobRole, p.orgUnit, ...p.skills]
            .filter(Boolean)
            .some((field) => String(field).toLowerCase().includes(needle)),
        )
      : people;

    return {
      people: filtered.slice(0, limit),
      total: filtered.length,
      truncated: filtered.length > limit,
    };
  }

  // ─── Assignments ───
  async listAssignments(businessId: string) {
    return this.host.prisma.client.orgAssignment.findMany({
      where: { businessId, endedAt: null },
      include: {
        orgUnit: true,
        jobRole: true,
        reportsTo: true,
        membership: { include: { user: { select: { id: true, email: true, name: true, firstName: true, lastName: true, avatarUrl: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Every id in an assignment must belong to the business in the route.
   *
   * The guard chain (AuthGuard, BusinessGuard, ModuleScopeGuard with
   * team:write) proves the CALLER belongs to :businessId. It says nothing about
   * the ids in the body, and the DTO validates that they are strings — which is
   * the shape of hole that looks closed because something is clearly checking
   * something.
   *
   * What that cost here: createAssignment ends by writing
   *
   *   membership.update({ where: { id: dto.membershipId }, data: {
   *     permissionScopes: jobRole.permissions, maxApprovalTier: jobRole.defaultApprovalTier } })
   *
   * on a caller-supplied membershipId, with a jobRole the caller also names. So
   * anyone with team:write in one business could rewrite the permission scopes
   * and approval tier of ANY membership in ANY business — including their own
   * low-privilege membership elsewhere, using a job role they had every right to
   * create at tier 4 in their own org. That is cross-tenant privilege
   * escalation reached with two legitimate API calls.
   *
   * userId is checked against the membership rather than merely for presence:
   * OrgAssignment.userId is denormalised "for quick lookups", so a mismatch
   * silently attributes one person's assignment to another.
   */
  async assertAssignmentRefs(
    businessId: string,
    refs: {
      membershipId?: string;
      userId?: string;
      orgUnitId?: string;
      jobRoleId?: string | null;
      reportsToId?: string | null;
    },
  ): Promise<void> {
    const checks: Array<Promise<void>> = [];

    if (refs.membershipId) {
      checks.push(
        (async () => {
          const membership = await this.host.prisma.client.membership.findFirst({
            where: { id: refs.membershipId, businessId },
            select: { userId: true },
          });
          if (!membership) throw new NotFoundException('Membership not found');
          if (refs.userId && refs.userId !== membership.userId) {
            throw new BadRequestException('userId does not belong to that membership');
          }
        })(),
      );
    }

    if (refs.orgUnitId) {
      checks.push(
        (async () => {
          const unit = await this.host.prisma.client.orgUnit.findFirst({
            where: { id: refs.orgUnitId, businessId },
            select: { id: true },
          });
          if (!unit) throw new NotFoundException('Org unit not found');
        })(),
      );
    }

    if (refs.jobRoleId) {
      checks.push(
        (async () => {
          const role = await this.host.prisma.client.jobRole.findFirst({
            where: { id: refs.jobRoleId as string, businessId },
            select: { id: true },
          });
          if (!role) throw new NotFoundException('Job role not found');
        })(),
      );
    }

    if (refs.reportsToId) {
      checks.push(
        (async () => {
          const manager = await this.host.prisma.client.orgAssignment.findFirst({
            where: { id: refs.reportsToId as string, businessId },
            select: { id: true },
          });
          if (!manager) throw new NotFoundException('Reporting line not found');
        })(),
      );
    }

    await Promise.all(checks);
  }

  /**
   * V1-21: everything is checked BEFORE anything is written, and the copy written is the
   * one checked:
   *   - a membership-backed position copies its job role onto the member: the stored map
   *     must be in the vocabulary (400), and the copy may not rewrite a member above the
   *     requester nor leave it above the requester, the requester's own membership
   *     included (403); a copy that changes the member also needs team:admin (F3);
   *   - the job role is a grant to whoever holds the position, contact-only positions
   *     included (403 above the requester; F1);
   *   - a phone, email or reply approval on a member's position may not be set by a
   *     requester the member exceeds (F2).
   * `requesterId` is required; without one the call is refused (CR-V21-02).
   */
  async createAssignment(businessId: string, dto: CreateAssignmentDto, requesterId: string) {
    this.host.requireRequester(requesterId);
    // UNION, not a choice. Two branches inserted at the same point doing
    // different jobs: the contact-only branch decides whether membershipId is
    // even set, and assertAssignmentRefs scopes every id arriving from the body
    // to businessId. Shape first, then ownership — assertAssignmentRefs treats
    // every ref as optional, so it composes with membershipId: null.
    //
    // Picking a side here is the trap. assertAssignmentRefs is DEFINED above via
    // a clean auto-merge, so taking integration's side alone leaves a fully
    // written security method that nothing calls, and silently reopens the
    // cross-tenant privilege escalation it exists to close.
    const isContactOnly = dto.isContactOnly ?? !dto.membershipId;
    if (isContactOnly) {
      if (!dto.contactName || !dto.contactPhone) {
        throw new BadRequestException('Contact-only positions require contactName and contactPhone');
      }
    } else if (!dto.membershipId) {
      throw new BadRequestException('Provide membershipId, or set isContactOnly with contactName + contactPhone');
    }

    const normalizedPhone = normalizePhone(dto.contactPhone);
    if (normalizedPhone) {
      const existing = await this.host.prisma.client.orgAssignment.findFirst({
        where: { businessId, contactPhone: normalizedPhone, endedAt: null },
      });
      if (existing) {
        throw new BadRequestException('Another active position already uses this phone number');
      }
    }
    // V1-21b review 7 INP4-3: KEY knows a staff sender only by the phone, and a contact-only
    // position has no membership to bound it. On a member's own phone it would outlive any
    // narrowing of that member over HTTP; their position belongs on their membership.
    if (isContactOnly && normalizedPhone && (await this.host.membersByPhone(businessId, normalizedPhone)).length) {
      throw new BadRequestException(REFUSED_MEMBER_PHONE);
    }

    await this.host.assertAssignmentRefs(businessId, dto);

    const bound = await this.host.grantBound(businessId, requesterId);
    const role = dto.jobRoleId ? await this.host.jobRoleOf(businessId, dto.jobRoleId) : null;
    // 400 before 403: a map outside the vocabulary is never copied onto a membership.
    const copy = !isContactOnly && role ? this.host.vocabularyCopy(role) : null;
    if (role) await this.host.assertMayGrantJobRole(bound, role);
    const target = isContactOnly ? null : await this.host.targetOf(businessId, dto.membershipId!);
    if (!isContactOnly && (normalizedPhone || dto.contactEmail || dto.autoApprovalViaReply)) {
      await this.host.assertMayChangePosition(bound, { holder: target, jobRole: null });
    }
    const checked = copy ? await this.host.assertMayCopy(bound, target, copy) : null;

    const assignment = await this.host.prisma.client.orgAssignment.create({
      data: {
        businessId,
        membershipId: isContactOnly ? null : dto.membershipId,
        userId: isContactOnly ? null : dto.userId,
        isContactOnly,
        contactName: dto.contactName,
        contactEmail: dto.contactEmail,
        contactPhone: normalizedPhone,
        preferredChannel: dto.preferredChannel ?? 'whatsapp',
        autoApprovalViaReply: dto.autoApprovalViaReply ?? false,
        orgUnitId: dto.orgUnitId,
        jobRoleId: dto.jobRoleId,
        reportsToId: dto.reportsToId,
        isPrimary: dto.isPrimary ?? true,
      },
      include: { jobRole: true },
    });

    // Sync JobRole permissions to Membership (membership-backed positions only —
    // contact-only staff have no Membership row to sync onto; their tool/approval
    // scope is enforced via the JobRole lookup directly wherever they're delegated to,
    // which is why the role itself was bounded above)
    if (checked) {
      await this.host.writeCopy(businessId, requesterId, dto.membershipId!, checked, {
        reason: 'assigned',
        assignmentId: assignment.id,
        jobRoleId: dto.jobRoleId,
      });
    }

    return assignment;
  }

  /**
   * Resolve an inbound WhatsApp/SMS phone number to the staff position it belongs
   * to, so a message from that number can be routed to KEY as a staff command
   * instead of the customer-contact intake pipeline. Returns null for unmatched
   * numbers (the normal case — most inbound messages are from customers). The
   * holder's membership comes with it: on the membership path its scopes, not
   * the JobRole map, are what HTTP enforces, and they bound the position's KEY
   * envelope (JobRolePolicyService.envelopeForPosition, V1-21b review 4 IC3-1), and so
   * does its user's account state: AuthMiddleware refuses a soft-deleted or banned user
   * every route, and the envelope then keeps the baseline only (review 5 INP4-1).
   *
   * `membership` is the holder's row in this business, the (user, business) row
   * ModuleScopeGuard reads (review 7 INP4-2): an assignment written before
   * assertAssignmentRefs can name the holder's membership in another business, and that row
   * is looked up again here instead of being handed on. `phoneMembers` are the memberships of
   * this business's members whose account phone is this phone (review 7 INP4-3): KEY knows the
   * sender only by the phone, so the envelope is bounded by each of them too.
   */
  async resolveStaffByPhone(businessId: string, phone: string) {
    const normalized = normalizePhone(phone);
    if (!normalized) return null;
    const assignment = await this.host.prisma.client.orgAssignment.findFirst({
      where: { businessId, contactPhone: normalized, endedAt: null },
      include: {
        jobRole: true,
        orgUnit: true,
        membership: { include: { user: { select: HOLDER_ACCOUNT } } },
      },
    });
    if (!assignment) return null;
    const [membership, phoneMembers] = await Promise.all([
      this.host.holderMembershipHere(businessId, assignment),
      this.host.membersByPhone(businessId, normalized),
    ]);
    return { ...assignment, membership, phoneMembers };
  }

  /**
   * The membership HTTP reads for the holder of `assignment` in `businessId` (V1-21b review 7
   * INP4-2): see position-holders.ts, which AiOversightService.resolveApprovalByAssignment reads
   * too, so a reply approval is capped by the same row as the envelope (review 9 WB-1).
   */
  holderMembershipHere(businessId: string, assignment: Parameters<typeof holderMembershipHere>[2]) {
    return holderMembershipHere(this.host.prisma, businessId, assignment);
  }

  /**
   * The memberships of `businessId` whose user's account phone is `phone`, however either is
   * spelled (V1-21b review 7 INP4-3; review 9 FB-2: '868-555-0122' is '+18685550122'). Every
   * member with a phone is read: a cap on the number of rows could leave the matching one out.
   */
  membersByPhone(businessId: string, phone: string) {
    return membersByPhone(this.host.prisma, businessId, phone);
  }

  /** Persist the KEY chat session id for a position's WhatsApp/SMS conversation. */
  async setActiveFlowSession(assignmentId: string, sessionId: string | null) {
    await this.host.prisma.client.orgAssignment.update({
      where: { id: assignmentId },
      data: { activeFlowSessionId: sessionId },
    });
  }

  async getAssignment(businessId: string, id: string) {
    const a = await this.host.prisma.client.orgAssignment.findFirst({
      where: { id, businessId },
      include: {
        orgUnit: true,
        jobRole: true,
        reportsTo: true,
        membership: { include: { user: { select: { id: true, email: true, name: true, firstName: true, lastName: true, avatarUrl: true } } } },
      },
    });
    if (!a) throw new NotFoundException('Assignment not found');
    return a;
  }

  /**
   * V1-21: on an active membership-backed position, ending it (endedAt) recomputes the
   * member's copy from its remaining positions (recomputedCopy) instead of leaving the
   * ended role's map in place, when the member still holds that role's copy (CR-V21-03);
   * otherwise a new jobRoleId copies that role, as before. An ended position syncs
   * nothing. Either copy is bounded by the requester as on create (assertMayCopy) before
   * the assignment is written: a restricted member cannot lift its own restriction by
   * ending its position. A change to the position's role, end, phone, email, channel or
   * reply approval is refused when the position is above the requester (F2), and a new
   * role is a grant to its holder, contact-only included (F1). Other fields are cosmetic.
   */
  async updateAssignment(businessId: string, id: string, dto: UpdateAssignmentDto, requesterId: string) {
    this.host.requireRequester(requesterId);
    const existing = await this.host.getAssignment(businessId, id);
    // UNION — same reasoning as createAssignment above.
    let normalizedPhone: string | null | undefined;
    if (dto.contactPhone !== undefined) {
      normalizedPhone = normalizePhone(dto.contactPhone);
      if (normalizedPhone) {
        const clash = await this.host.prisma.client.orgAssignment.findFirst({
          where: { businessId, contactPhone: normalizedPhone, endedAt: null, id: { not: id } },
        });
        if (clash) throw new BadRequestException('Another active position already uses this phone number');
        // V1-21b review 7 INP4-3, as on create.
        if (existing.isContactOnly && (await this.host.membersByPhone(businessId, normalizedPhone)).length) {
          throw new BadRequestException(REFUSED_MEMBER_PHONE);
        }
      }
    }

    // membershipId comes from `existing`, which getAssignment already scoped —
    // but jobRoleId, orgUnitId and reportsToId all arrive from the body and
    // reach the same permission-syncing write.
    await this.host.assertAssignmentRefs(businessId, dto);

    const bound = await this.host.grantBound(businessId, requesterId);
    const membershipId = !existing.isContactOnly ? existing.membershipId : null;
    if (touchesAuthority(dto)) {
      await this.host.assertMayChangePosition(bound, { holder: membershipId ? existing.membership : null, jobRole: existing.jobRole });
    }
    const target = membershipId ? await this.host.targetOf(businessId, membershipId) : null;
    const role = dto.jobRoleId ? await this.host.jobRoleOf(businessId, dto.jobRoleId) : null;
    const active = existing.endedAt === null;
    const recomputes = !!target && active && !!dto.endedAt && !!existing.jobRole && holdsCopy(target, copyOf(existing.jobRole));
    const syncs = !!target && active && !dto.endedAt && !!role;
    const copy = recomputes
      ? await this.host.recomputedCopy(businessId, membershipId!, { assignmentId: id })
      : syncs
        ? this.host.vocabularyCopy(role!)
        : null;
    if (role) await this.host.assertMayGrantJobRole(bound, role);
    const checked = copy ? await this.host.assertMayCopy(bound, target, copy) : null;

    const updated = await this.host.prisma.client.orgAssignment.update({
      where: { id },
      data: {
        orgUnitId: dto.orgUnitId,
        jobRoleId: dto.jobRoleId,
        reportsToId: dto.reportsToId,
        isPrimary: dto.isPrimary,
        endedAt: dto.endedAt ? new Date(dto.endedAt) : undefined,
        contactName: dto.contactName,
        contactEmail: dto.contactEmail,
        contactPhone: normalizedPhone,
        preferredChannel: dto.preferredChannel,
        autoApprovalViaReply: dto.autoApprovalViaReply,
      },
      include: { jobRole: true },
    });

    // Sync the member's copy (membership-backed only): recomputed when the position ends,
    // the new JobRole's when the role changes on an active position — the copy checked above.
    if (membershipId && checked) {
      await this.host.writeCopy(businessId, requesterId, membershipId, checked, {
        reason: recomputes ? 'position_ended' : 'assigned',
        assignmentId: id,
        jobRoleId: recomputes ? existing.jobRoleId : dto.jobRoleId,
      });
    }

    return updated;
  }

  /**
   * V1-21: deleting a position is refused when the position is above the requester (F2);
   * deleting an active one recomputes the member's copy, when the member still holds it,
   * bounded as ending it is.
   */
  async deleteAssignment(businessId: string, id: string, requesterId: string) {
    this.host.requireRequester(requesterId);
    const existing = await this.host.getAssignment(businessId, id);
    const bound = await this.host.grantBound(businessId, requesterId);
    const membershipId = !existing.isContactOnly ? existing.membershipId : null;
    await this.host.assertMayChangePosition(bound, { holder: membershipId ? existing.membership : null, jobRole: existing.jobRole });
    const target = membershipId ? await this.host.targetOf(businessId, membershipId) : null;
    const recomputes =
      !!target && existing.endedAt === null && !!existing.jobRole && holdsCopy(target, copyOf(existing.jobRole));
    const checked = recomputes
      ? await this.host.assertMayCopy(bound, target, await this.host.recomputedCopy(businessId, membershipId!, { assignmentId: id }))
      : null;
    const deleted = await this.host.prisma.client.orgAssignment.delete({ where: { id } });
    if (membershipId && checked) {
      await this.host.writeCopy(businessId, requesterId, membershipId, checked, {
        reason: 'position_deleted',
        assignmentId: id,
        jobRoleId: existing.jobRoleId,
      });
    }
    return deleted;
  }

  /**
   * Find who holds a position, works in an org unit, or matches a name —
   * powers KEY's "who's the bookkeeper?" / "who does Maria report to?" queries.
   */
  async findPeople(businessId: string, filters: { jobRoleName?: string; orgUnitName?: string; personName?: string }) {
    if (!filters.jobRoleName && !filters.orgUnitName && !filters.personName) {
      throw new BadRequestException('Provide at least one of jobRoleName, orgUnitName, or personName');
    }
    return this.host.prisma.client.orgAssignment.findMany({
      where: {
        businessId,
        endedAt: null,
        ...(filters.jobRoleName ? { jobRole: { name: { contains: filters.jobRoleName, mode: 'insensitive' } } } : {}),
        ...(filters.orgUnitName ? { orgUnit: { name: { contains: filters.orgUnitName, mode: 'insensitive' } } } : {}),
        ...(filters.personName ? {
          OR: [
            { contactName: { contains: filters.personName, mode: 'insensitive' } },
            { membership: { user: { OR: [
              { name: { contains: filters.personName, mode: 'insensitive' } },
              { firstName: { contains: filters.personName, mode: 'insensitive' } },
              { lastName: { contains: filters.personName, mode: 'insensitive' } },
            ] } } },
          ],
        } : {}),
      },
      include: {
        orgUnit: true,
        jobRole: true,
        reportsTo: { include: { jobRole: true, membership: { include: { user: { select: { id: true, name: true, email: true } } } } } },
        directReports: { include: { jobRole: true } },
        membership: { include: { user: { select: { id: true, email: true, name: true, firstName: true, lastName: true, avatarUrl: true } } } },
      },
    });
  }

  // ─── Delegation Rules ───
  async listDelegationRules(businessId: string) {
    return this.host.prisma.client.delegationRule.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * DelegationRule.delegatorId/delegateId are opaque strings (not FK-enforced,
   * matching the model's own comment). Now that KEY can call
   * createDelegationRule/updateDelegationRule directly, a hallucinated or
   * mistyped id would otherwise create a dangling, silently-ineffective rule —
   * validate both ids resolve to active assignments in this business first.
   */
  async assertActiveAssignment(businessId: string, id: string, label: string): Promise<void> {
    const found = await this.host.prisma.client.orgAssignment.findFirst({
      where: { id, businessId, endedAt: null },
      select: { id: true },
    });
    if (!found) throw new BadRequestException(`${label} "${id}" is not an active position in this business`);
  }

  async createDelegationRule(businessId: string, dto: CreateDelegationRuleDto) {
    await Promise.all([
      this.host.assertActiveAssignment(businessId, dto.delegatorId, 'delegatorId'),
      this.host.assertActiveAssignment(businessId, dto.delegateId, 'delegateId'),
    ]);
    return this.host.prisma.client.delegationRule.create({
      data: {
        businessId,
        delegatorId: dto.delegatorId,
        delegateId: dto.delegateId,
        scope: dto.scope,
        maxTier: dto.maxTier,
        activeUntil: dto.activeUntil ? new Date(dto.activeUntil) : undefined,
        reason: dto.reason,
      },
    });
  }

  async getDelegationRule(businessId: string, id: string) {
    const r = await this.host.prisma.client.delegationRule.findFirst({
      where: { id, businessId },
    });
    if (!r) throw new NotFoundException('Delegation rule not found');
    return r;
  }

  async updateDelegationRule(businessId: string, id: string, dto: UpdateDelegationRuleDto) {
    await this.host.getDelegationRule(businessId, id);
    await Promise.all([
      dto.delegatorId ? this.host.assertActiveAssignment(businessId, dto.delegatorId, 'delegatorId') : Promise.resolve(),
      dto.delegateId ? this.host.assertActiveAssignment(businessId, dto.delegateId, 'delegateId') : Promise.resolve(),
    ]);
    return this.host.prisma.client.delegationRule.update({
      where: { id },
      data: {
        delegatorId: dto.delegatorId,
        delegateId: dto.delegateId,
        scope: dto.scope,
        maxTier: dto.maxTier,
        activeUntil: dto.activeUntil ? new Date(dto.activeUntil) : undefined,
        reason: dto.reason,
        isActive: dto.isActive,
      },
    });
  }

  async deleteDelegationRule(businessId: string, id: string) {
    await this.host.getDelegationRule(businessId, id);
    return this.host.prisma.client.delegationRule.delete({ where: { id } });
  }

  // ─── Org Chart / Tree ───
  async getOrgTree(businessId: string) {
    const units = await this.host.prisma.client.orgUnit.findMany({
      where: { businessId },
      include: {
        children: true,
        assignments: {
          where: { endedAt: null },
          include: { jobRole: true },
        },
      },
      orderBy: { name: 'asc' },
    });
    const rootUnits = units.filter((u) => !u.parentId);
    return { units, rootUnits };
  }

  // ─── Stats ───
  async getStats(businessId: string) {
    const [unitCount, roleCount, assignmentCount, delegationCount] = await Promise.all([
      this.host.prisma.client.orgUnit.count({ where: { businessId } }),
      this.host.prisma.client.jobRole.count({ where: { businessId } }),
      this.host.prisma.client.orgAssignment.count({ where: { businessId, endedAt: null } }),
      this.host.prisma.client.delegationRule.count({ where: { businessId, isActive: true } }),
    ]);
    return { unitCount, roleCount, assignmentCount, delegationCount };
  }
}
