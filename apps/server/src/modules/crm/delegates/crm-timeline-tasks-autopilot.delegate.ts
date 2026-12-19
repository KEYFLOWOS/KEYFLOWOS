import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { contactWhereBase } from '../crm.helpers';
import { EvidenceService } from '../../evidence/evidence.service';
import { ContactAuditService, type ContactAuditActor, type ContactAuditContext } from '../privacy/contact-audit.service';
import { CONTACT_TASK_SUMMARY_SELECT } from '../crm-timeline.helpers';

export interface CrmTimelineTasksAutopilotHost {
  assertContact(businessId: string, contactId: string): Promise<any>;
  readonly prisma: PrismaService;
  resolveAuditActor(audit?: ContactAuditContext | null, fallbackUserId?: string | null): ContactAuditActor;
  parseDateOrNull(input?: string | null): any;
  contactAudit: ContactAuditService;
  logEvent(businessId: string, contactId: string, type: string, data: any, meta?: { actorType?: string; actorId?: string; source?: string; feedCopy?: boolean }, tx?: {
      contactEvent: { create: (args: any) => Promise<{ id: string }> };
      contact?: { update: (args: any) => Promise<unknown> };
    }): Promise<any>;
  readonly events: EventEmitter2;
  eventMetaForAudit(audit?: ContactAuditContext | null, source?: any): { actorType?: string; actorId?: string; source?: string } | undefined;
  readonly evidence: EvidenceService;
}

export class CrmTimelineTasksAutopilotDelegate {
  constructor(private readonly host: CrmTimelineTasksAutopilotHost) {}

  /**
   * GET tasks (a customer's Tasks tab with ?contactId=, the business's list
   * without it) and the KEY CRM adapter. V1-63 review repair (SEC-OB-1,
   * OB-COR-1, SEC-OB-2; D-37, D-63, D-90, D-100), as dueTasks reads
   * (W9-CRM-RESIDUALS SEC-L81-3): only tasks of live contacts of the business
   * are listed, so a soft-deleted contact's (a forget in its grace period) is
   * not, for the OWNER either; `visibility` is the caller's CRM visibility
   * clause (GET tasks passes the member's; null or absent for the OWNER,
   * SUPER_ADMIN and internal callers), and with one only the tasks of contacts
   * the member may open are listed. Every task carries the contact summary,
   * never the stored row (notesInternal, custom fields, the stored money fields
   * withoutStoredMoney withholds).
   */
  async listContactTasks(input: {
    businessId: string;
    contactId?: string;
    status?: string;
    dueBefore?: Date;
    visibility?: Prisma.ContactWhereInput | null;
  }) {
    const where: any = {
      businessId: input.businessId,
      contact: { ...contactWhereBase(input.businessId), ...(input.visibility ? { AND: [input.visibility] } : {}) },
    };
    if (input.contactId) {
      await this.host.assertContact(input.businessId, input.contactId);
      where.contactId = input.contactId;
    }
    if (input.status) where.status = input.status;
    if (input.dueBefore) where.dueDate = { lte: input.dueBefore };
    // By due date (undated last), then the newest first. Two sort fields are an
    // array, one object each: an object with both answered 500, so a customer's
    // Tasks tab said 'No tasks yet' right after 'Task added' (sweep BUG-036).
    return this.host.prisma.client.contactTask.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      include: { contact: { select: CONTACT_TASK_SUMMARY_SELECT } },
      take: 100,
    });
  }

  async addTask(
    input: {
      businessId: string;
      contactId: string;
      title: string;
      dueDate?: string | null;
      priority?: string | null;
      assigneeId?: string | null;
      assigneeType?: string | null;
      remindAt?: string | null;
      creatorId?: string | null;
      source?: string | null;
    },
    audit?: ContactAuditContext,
  ) {
    await this.host.assertContact(input.businessId, input.contactId);
    const actor = this.host.resolveAuditActor(audit, input.creatorId);

    const task = await this.host.prisma.client.$transaction(async (tx) => {
      const created = await tx.contactTask.create({
        data: {
          businessId: input.businessId,
          contactId: input.contactId,
          title: input.title,
          dueDate: this.host.parseDateOrNull(input.dueDate),
          priority: input.priority ?? 'NORMAL',
          assigneeId: input.assigneeId ?? null,
          remindAt: this.host.parseDateOrNull(input.remindAt),
          source: input.source ?? 'manual',
        },
      });

      // Phase 3: polymorphic task assignment (atomic)
      if (input.assigneeId) {
        let assignableType: string = (input.assigneeType as any) ?? 'User';
        const [user, staff] = await Promise.all([
          tx.user.findUnique({ where: { id: input.assigneeId }, select: { id: true } }),
          tx.staffMember.findUnique({ where: { id: input.assigneeId }, select: { id: true } }),
        ]);
        if (staff) assignableType = 'StaffMember';
        else if (user) assignableType = 'User';

        await tx.taskAssignment.create({
          data: {
            taskType: 'ContactTask',
            taskId: created.id,
            assignableType,
            assignableId: input.assigneeId,
            assignedBy: input.creatorId ?? 'system',
            reason: 'task_created',
          },
        });
      }

      // D-25 / D-207 (FU-CONTACT-AUDIT-RESIDUAL): task, assignment, audit row
      // and task.created event commit or roll back atomically.
      await this.host.contactAudit.write(
        {
          businessId: input.businessId,
          contactId: input.contactId,
          action: 'task_added',
          entityType: 'task',
          entityId: created.id,
          after: {
            title: created.title,
            dueDate: input.dueDate ?? null,
            priority: created.priority,
            assigneeId: created.assigneeId,
          },
          actor,
          ip: audit?.ip ?? null,
          userAgent: audit?.userAgent ?? null,
          reason: audit?.reason ?? null,
        },
        tx,
      );

      await this.host.logEvent(
        input.businessId,
        input.contactId,
        'task.created',
        {
          title: input.title,
          dueDate: input.dueDate,
          priority: input.priority ?? 'NORMAL',
          assigneeId: input.assigneeId,
        },
        { actorType: actor.type, actorId: actor.id ?? undefined, source: input.source ?? 'crm' },
        tx,
      );

      return created;
    });

    this.host.events.emit('contact_task.created', { task, businessId: input.businessId });
    return task;
  }

  async updateTask(
    input: { businessId: string; taskId: string; title?: string; dueDate?: string; priority?: string; remindAt?: string },
    audit?: ContactAuditContext,
  ) {
    const actor = this.host.resolveAuditActor(audit);
    const { task, updated } = await this.host.prisma.client.$transaction(async (tx) => {
      const existing = await tx.contactTask.findFirst({
        where: { id: input.taskId, businessId: input.businessId },
      });
      if (!existing) throw new NotFoundException('Task not found');
      const data: any = {};
      if (input.title !== undefined) data.title = input.title;
      if (input.dueDate !== undefined) data.dueDate = input.dueDate ? new Date(input.dueDate) : null;
      if (input.priority !== undefined) data.priority = input.priority;
      if (input.remindAt !== undefined) data.remindAt = input.remindAt ? new Date(input.remindAt) : null;
      const next = await tx.contactTask.update({
        where: { id: input.taskId },
        data,
      });
      await this.host.contactAudit.write(
        {
          businessId: input.businessId,
          contactId: existing.contactId,
          action: 'task_updated',
          entityType: 'task',
          entityId: existing.id,
          before: { title: existing.title, dueDate: existing.dueDate, priority: existing.priority, remindAt: existing.remindAt },
          after: { title: next.title, dueDate: next.dueDate, priority: next.priority, remindAt: next.remindAt },
          actor,
          ip: audit?.ip ?? null,
          userAgent: audit?.userAgent ?? null,
          reason: audit?.reason ?? null,
        },
        tx,
      );
      await this.host.logEvent(
        input.businessId,
        existing.contactId,
        'task.updated',
        { taskId: existing.id, title: next.title },
        this.host.eventMetaForAudit(audit),
        tx,
      );
      return { task: existing, updated: next };
    });
    this.host.events.emit('contact_task.updated', { task: updated, businessId: input.businessId });
    if (input.dueDate !== undefined && input.dueDate !== (task.dueDate?.toISOString?.() ?? null)) {
      this.host.events.emit('contact_task.rescheduled', { task: updated, businessId: input.businessId });
    }
    return updated;
  }

  async deleteTask(
    input: { businessId: string; taskId: string },
    audit?: ContactAuditContext,
  ) {
    const actor = this.host.resolveAuditActor(audit);
    const taskId = await this.host.prisma.client.$transaction(async (tx) => {
      const task = await tx.contactTask.findFirst({
        where: { id: input.taskId, businessId: input.businessId },
      });
      if (!task) throw new NotFoundException('Task not found');
      await tx.contactTask.delete({ where: { id: input.taskId } });
      await this.host.contactAudit.write(
        {
          businessId: input.businessId,
          contactId: task.contactId,
          action: 'task_deleted',
          entityType: 'task',
          entityId: task.id,
          before: { title: task.title, status: task.status, priority: task.priority },
          actor,
          ip: audit?.ip ?? null,
          userAgent: audit?.userAgent ?? null,
          reason: audit?.reason ?? null,
        },
        tx,
      );
      await this.host.logEvent(
        input.businessId,
        task.contactId,
        'task.deleted',
        { taskId: task.id, title: task.title },
        this.host.eventMetaForAudit(audit),
        tx,
      );
      return task.id;
    });
    this.host.events.emit('contact_task.deleted', { businessId: input.businessId, taskId });
    return { deleted: true };
  }

  async completeTask(
    input: { businessId: string; taskId: string; evidenceIds?: string[] },
    audit?: ContactAuditContext,
  ) {
    const task = await this.host.prisma.client.contactTask.findFirst({
      where: { id: input.taskId, businessId: input.businessId },
    });
    if (!task) throw new NotFoundException('Task not found');

    // Phase 2: Check evidence requirement
    if (task.evidenceRequired) {
      const check = await this.host.evidence.checkTaskEvidence('ContactTask', input.taskId);
      if (!check.hasEvidence && (!input.evidenceIds || input.evidenceIds.length === 0)) {
        throw new BadRequestException(
          `This task requires evidence before completion. Please submit proof (photo, file, note, etc.) and try again.`
        );
      }
    }

    const actor = this.host.resolveAuditActor(audit);
    const updated = await this.host.prisma.client.$transaction(async (tx) => {
      const next = await tx.contactTask.update({
        where: { id: input.taskId },
        data: { status: 'DONE', completedAt: new Date() },
      });
      await this.host.contactAudit.write(
        {
          businessId: input.businessId,
          contactId: task.contactId,
          action: 'task_completed',
          entityType: 'task',
          entityId: task.id,
          before: { status: task.status },
          after: { status: 'DONE' },
          actor,
          ip: audit?.ip ?? null,
          userAgent: audit?.userAgent ?? null,
          reason: audit?.reason ?? null,
        },
        tx,
      );
      await this.host.logEvent(
        input.businessId,
        task.contactId,
        'task.completed',
        {
          taskId: task.id,
          title: task.title,
          evidenceIds: input.evidenceIds ?? [],
        },
        this.host.eventMetaForAudit(audit),
        tx,
      );
      return next;
    });
    this.host.events.emit('contact_task.completed', { task: updated, businessId: input.businessId });
    return updated;
  }

  async reopenTask(
    input: { businessId: string; taskId: string },
    audit?: ContactAuditContext,
  ) {
    const actor = this.host.resolveAuditActor(audit);
    const updated = await this.host.prisma.client.$transaction(async (tx) => {
      const task = await tx.contactTask.findFirst({
        where: { id: input.taskId, businessId: input.businessId },
      });
      if (!task) throw new NotFoundException('Task not found');

      const next = await tx.contactTask.update({
        where: { id: input.taskId },
        data: { status: 'OPEN', completedAt: null },
      });
      await this.host.contactAudit.write(
        {
          businessId: input.businessId,
          contactId: task.contactId,
          action: 'task_updated',
          entityType: 'task',
          entityId: task.id,
          before: { status: task.status },
          after: { status: 'OPEN' },
          actor,
          ip: audit?.ip ?? null,
          userAgent: audit?.userAgent ?? null,
          reason: audit?.reason ?? 'task.reopened',
        },
        tx,
      );
      await this.host.logEvent(
        input.businessId,
        task.contactId,
        'task.reopened',
        { taskId: task.id, title: task.title },
        this.host.eventMetaForAudit(audit),
        tx,
      );
      return next;
    });
    this.host.events.emit('contact_task.reopened', { task: updated, businessId: input.businessId });
    return updated;
  }

  /**
   * W9-CRM-RESIDUALS (review SEC-L81-3, D-37): `visibility` is the caller's CRM
   * visibility clause (GET tasks/due passes the member's; null or absent for the
   * OWNER, SUPER_ADMIN and internal callers): with one, only tasks of live
   * contacts of the business the member may open are listed. Every task carries
   * a contact summary, never the full row (notesInternal, custom fields).
   */
  async dueTasks(input: { businessId: string; windowDays?: number; visibility?: Prisma.ContactWhereInput | null }) {
    const windowDays = input.windowDays ?? 7;
    const now = new Date();
    const soon = new Date();
    soon.setDate(soon.getDate() + windowDays);
    return this.host.prisma.client.contactTask.findMany({
        where: {
          businessId: input.businessId,
          status: { not: 'DONE' },
          OR: [
            { dueDate: { lte: now } },
            { dueDate: { lte: soon } },
            { remindAt: { lte: soon } },
          ],
          ...(input.visibility ? { contact: { ...contactWhereBase(input.businessId), AND: [input.visibility] } } : {}),
        },
      orderBy: { dueDate: 'asc' },
      include: { contact: { select: CONTACT_TASK_SUMMARY_SELECT } },
      take: 50,
    });
  }

  async approveAutopilotAction(input: { businessId: string; actionId: string }) {
    const parts = input.actionId.split('_');
    const actionType = parts[0];
    const id = parts.slice(1).join('_');
    let contactId = id;

    const ACTION_TASK_MAP: Record<string, { titleFn: (name: string) => string; priority: string }> = {
      checkin: { titleFn: (n) => `Check in with ${n} — scheduled by autopilot`, priority: 'MEDIUM' },
      nudge: { titleFn: (n) => `Send nurture email to ${n} — cold lead re-engagement`, priority: 'MEDIUM' },
      autowelcome: { titleFn: (n) => `Send welcome message to ${n}`, priority: 'HIGH' },
      stalenudge: { titleFn: (n) => `Send incentive offer to ${n} — stale prospect`, priority: 'MEDIUM' },
      postbooking: { titleFn: (n) => `Send post-session follow-up`, priority: 'MEDIUM' },
    };

    try {
      if (actionType === 'overdue' && parts[1] === 'inv') {
        const invoiceId = parts.slice(2).join('_');
        const invoice = await this.host.prisma.client.invoice.findFirst({
          where: { id: invoiceId, businessId: input.businessId },
        });
        contactId = invoice?.contactId || invoiceId;
        if (contactId) {
          await this.host.prisma.client.contactTask.create({
            data: {
              businessId: input.businessId,
              contactId,
              title: `Send payment reminder for invoice ${invoice?.invoiceNumber || invoiceId}`,
              status: 'OPEN',
              priority: 'HIGH',
              dueDate: new Date(),
              source: 'autopilot',
            },
          });
        }
      } else if (ACTION_TASK_MAP[actionType]) {
        const mapping = ACTION_TASK_MAP[actionType];
        if (actionType === 'postbooking') {
          const booking = await this.host.prisma.client.booking.findFirst({
            where: { id, contact: { businessId: input.businessId, deletedAt: null } },
            select: { contactId: true, contact: { select: { firstName: true } } },
          });
          if (booking?.contactId) {
            contactId = booking.contactId;
            const name = booking.contact?.firstName || 'client';
            await this.host.prisma.client.contactTask.create({
              data: {
                businessId: input.businessId,
                contactId,
                title: mapping.titleFn(name),
                status: 'OPEN',
                priority: mapping.priority,
                dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
                source: 'autopilot',
              },
            });
          }
        } else {
          contactId = id;
          const contact = await this.host.prisma.client.contact.findFirst({
            where: { id: contactId, businessId: input.businessId, deletedAt: null },
          });
          if (contact) {
            await this.host.prisma.client.contactTask.create({
              data: {
                businessId: input.businessId,
                contactId,
                title: mapping.titleFn(contact.firstName || 'contact'),
                status: 'OPEN',
                priority: mapping.priority,
                dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
                source: 'autopilot',
              },
            });
          }
        }
      }
    } catch (err: any) {
      console.error('Error creating task for autopilot approval:', err);
    }

    await this.host.logEvent(input.businessId, contactId, 'autopilot.approved', {
      actionId: input.actionId,
    });
    return { approved: true, actionId: input.actionId };
  }

  async denyAutopilotAction(input: { businessId: string; actionId: string }) {
    const parts = input.actionId.split('_');
    const actionType = parts[0];
    const id = parts.slice(1).join('_');
    let contactId = id;

    if (actionType === 'overdue' && parts[1] === 'inv') {
      const invoiceId = parts.slice(2).join('_');
      const invoice = await this.host.prisma.client.invoice.findFirst({
        where: { id: invoiceId, businessId: input.businessId },
      });
      contactId = invoice?.contactId || invoiceId;
    } else if (actionType === 'postbooking') {
      const booking = await this.host.prisma.client.booking.findFirst({
        where: { id, contact: { businessId: input.businessId, deletedAt: null } },
        select: { contactId: true },
      });
      contactId = booking?.contactId || id;
    }

    await this.host.logEvent(input.businessId, contactId, 'autopilot.denied', {
      actionId: input.actionId,
    });
    return { denied: true, actionId: input.actionId };
  }
}
