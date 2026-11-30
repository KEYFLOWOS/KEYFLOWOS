import { protectedProcedure, router, type AppContext } from '../trpc';
import { TRPCError, type AnyRouter } from '@trpc/server';
import {
  resolveCrmAccessFromRecords,
  resolveCrmModuleLevel,
  visibilityClause,
  type CrmAccess,
  type CrmVisibilityClause,
} from '@keyflow/db';
import { z } from 'zod';
import { assertBusinessAccess } from '../lib/access';

interface ResolvedCrmCaller {
  actorUserId: string;
  access: CrmAccess;
  moduleLevel: CrmAccess['level'];
  visClause: CrmVisibilityClause | null;
}

async function resolveCrmContextForCaller(
  ctx: AppContext,
  businessId: string,
): Promise<ResolvedCrmCaller> {
  const actorUserId = ctx.user?.id;
  if (typeof actorUserId !== 'string' || actorUserId.trim().length === 0) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Unauthorized' });
  }
  const user = await ctx.db.user.findUnique({ where: { id: actorUserId } });
  const membership =
    !user || user.role === 'SUPER_ADMIN'
      ? null
      : await ctx.db.membership.findUnique({
          where: { userId_businessId: { userId: actorUserId, businessId } },
        });
  const resolved = resolveCrmAccessFromRecords(user, membership);
  if (!resolved.ok) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: resolved.reason === 'USER_NOT_FOUND' ? 'User not found' : 'Not a member of this business',
    });
  }
  const moduleLevel = resolveCrmModuleLevel(user, membership);
  if (moduleLevel === 'none' || resolved.access.level === 'none') {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'No CRM access',
    });
  }
  return {
    actorUserId,
    access: resolved.access,
    moduleLevel,
    visClause: visibilityClause(resolved.access, actorUserId),
  };
}

function assertCrmWriteAccess(caller: ResolvedCrmCaller): void {
  if (
    !caller.access.isSuperAdmin &&
    ((caller.moduleLevel !== 'write' && caller.moduleLevel !== 'admin') ||
      caller.access.editScope === 'none')
  ) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Insufficient CRM write permissions' });
  }
}

function assertCrmDeleteAccess(caller: ResolvedCrmCaller): void {
  if (
    !caller.access.isSuperAdmin &&
    ((caller.moduleLevel !== 'write' && caller.moduleLevel !== 'admin') ||
      caller.access.deleteScope === 'none')
  ) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Insufficient CRM delete permissions' });
  }
}

async function findVisibleContactOrThrow(
  ctx: AppContext,
  businessId: string,
  contactId: string,
  visClause: CrmVisibilityClause | null,
) {
  const where: Record<string, unknown> = {
    id: contactId,
    businessId,
    deletedAt: null,
  };
  if (visClause) {
    where.AND = [visClause];
  }
  const contact = await ctx.db.contact.findFirst({ where });
  if (!contact) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Contact not found' });
  }
  return contact;
}

export const crmRouter: AnyRouter = router({
  health: protectedProcedure.query(({ ctx }) => ({
    status: 'ok',
    module: 'crm',
    user: ctx.user,
  })),
  listContacts: protectedProcedure
    .input(
      z.object({
        businessId: z.string(),
        status: z.string().optional(),
        search: z.string().optional(),
        hasUnpaidInvoices: z.boolean().optional(),
        hasUpcomingBookings: z.boolean().optional(),
      }),
    )
    .query(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const { visClause } = await resolveCrmContextForCaller(ctx, input.businessId);
      const where: any = { businessId: input.businessId, deletedAt: null };
      if (visClause) where.AND = [visClause];
      if (input.status) where.status = input.status;
      if (input.search) {
        where.OR = [
          { firstName: { contains: input.search, mode: 'insensitive' } },
          { lastName: { contains: input.search, mode: 'insensitive' } },
          { email: { contains: input.search, mode: 'insensitive' } },
          { phone: { contains: input.search, mode: 'insensitive' } },
        ];
      }
      if (input.hasUnpaidInvoices) {
        where.invoices = {
          some: {
            status: { not: 'PAID' },
            deletedAt: null,
          },
        };
      }
      if (input.hasUpcomingBookings) {
        where.bookings = {
          some: {
            startTime: { gt: new Date() },
            deletedAt: null,
          },
        };
      }
      return ctx.db.contact.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          status: true,
          source: true,
          tags: true,
          custom: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    }),
  contactDetail: protectedProcedure
    .input(z.object({ businessId: z.string(), contactId: z.string() }))
    .query(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      // Apply the exact same CRM record-visibility rule as REST (V1-08 / P283)
      // before reading the contact or any child rows (events, notes, tasks).
      const { visClause } = await resolveCrmContextForCaller(ctx, input.businessId);
      const contact = await findVisibleContactOrThrow(ctx, input.businessId, input.contactId, visClause);
      const [events, notes, tasks] = await Promise.all([
        ctx.db.contactEvent.findMany({
          where: { businessId: input.businessId, contactId: input.contactId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        ctx.db.contactNote.findMany({
          where: { businessId: input.businessId, contactId: input.contactId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        ctx.db.contactTask.findMany({
          where: { businessId: input.businessId, contactId: input.contactId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);
      return { contact, events, notes, tasks };
    }),
  createContact: protectedProcedure
    .input(
      z.object({
        businessId: z.string(),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        companyName: z.string().optional(),
        status: z.string().optional(),
        source: z.string().optional(),
        tags: z.array(z.string()).optional(),
        custom: z.record(z.string(), z.any()).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const caller = await resolveCrmContextForCaller(ctx, input.businessId);
      assertCrmWriteAccess(caller);
      return ctx.db.contact.create({
        data: {
          businessId: input.businessId,
          ownerId: caller.actorUserId,
          firstName: input.firstName ?? null,
          lastName: input.lastName ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          companyName: input.companyName ?? null,
          status: input.status ?? undefined,
          source: input.source ?? null,
          tags: input.tags ?? [],
          custom: input.custom ?? {},
        },
      });
    }),
  updateContact: protectedProcedure
    .input(
      z.object({
        businessId: z.string(),
        contactId: z.string(),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        companyName: z.string().optional(),
        status: z.string().optional(),
        source: z.string().optional(),
        tags: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const caller = await resolveCrmContextForCaller(ctx, input.businessId);
      assertCrmWriteAccess(caller);
      const contact = await findVisibleContactOrThrow(ctx, input.businessId, input.contactId, caller.visClause);
      if (
        !caller.access.isOwner &&
        !caller.access.isSuperAdmin &&
        caller.access.editScope === 'owned' &&
        contact.ownerId !== caller.actorUserId
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only edit contacts you own' });
      }
      return ctx.db.contact.update({
        where: { id: input.contactId, businessId: input.businessId },
        data: {
          firstName: input.firstName ?? undefined,
          lastName: input.lastName ?? undefined,
          email: input.email ?? undefined,
          phone: input.phone ?? undefined,
          companyName: input.companyName ?? undefined,
          status: input.status ?? undefined,
          source: input.source ?? undefined,
          tags: input.tags ?? undefined,
        },
      });
    }),
  softDeleteContact: protectedProcedure
    .input(z.object({ businessId: z.string(), contactId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const caller = await resolveCrmContextForCaller(ctx, input.businessId);
      assertCrmDeleteAccess(caller);
      const contact = await findVisibleContactOrThrow(ctx, input.businessId, input.contactId, caller.visClause);
      if (
        !caller.access.isOwner &&
        !caller.access.isSuperAdmin &&
        caller.access.deleteScope === 'owned' &&
        contact.ownerId !== caller.actorUserId
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only delete contacts you own' });
      }
      if (
        !caller.access.isOwner &&
        !caller.access.isSuperAdmin &&
        !caller.access.viewAll &&
        contact.ownerId !== caller.actorUserId
      ) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Contact not found' });
      }
      return ctx.db.contact.update({
        where: { id: input.contactId, businessId: input.businessId },
        data: { deletedAt: new Date() },
      });
    }),
  addNote: protectedProcedure
    .input(
      z.object({
        businessId: z.string(),
        contactId: z.string(),
        body: z.string().min(1),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const caller = await resolveCrmContextForCaller(ctx, input.businessId);
      assertCrmWriteAccess(caller);
      const contact = await findVisibleContactOrThrow(ctx, input.businessId, input.contactId, caller.visClause);
      if (
        !caller.access.isOwner &&
        !caller.access.isSuperAdmin &&
        caller.access.editScope === 'owned' &&
        contact.ownerId !== caller.actorUserId
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only edit contacts you own' });
      }
      return ctx.db.contactNote.create({
        data: {
          businessId: input.businessId,
          contactId: input.contactId,
          body: input.body,
        },
      });
    }),
  addTask: protectedProcedure
    .input(
      z.object({
        businessId: z.string(),
        contactId: z.string(),
        title: z.string().min(1),
        dueDate: z.string().datetime().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await assertBusinessAccess(ctx, input.businessId);
      const caller = await resolveCrmContextForCaller(ctx, input.businessId);
      assertCrmWriteAccess(caller);
      const contact = await findVisibleContactOrThrow(ctx, input.businessId, input.contactId, caller.visClause);
      if (
        !caller.access.isOwner &&
        !caller.access.isSuperAdmin &&
        caller.access.editScope === 'owned' &&
        contact.ownerId !== caller.actorUserId
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only edit contacts you own' });
      }
      return ctx.db.contactTask.create({
        data: {
          businessId: input.businessId,
          contactId: input.contactId,
          title: input.title,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        },
      });
    }),
});
