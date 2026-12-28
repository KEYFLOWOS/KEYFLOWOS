import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Injectable, Logger, Inject, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AiExecutionLogService } from './ai-execution-log.service';
import { CommerceService } from '../commerce/commerce.service';
import { CrmService } from '../crm/crm.service';
import { contactWhereWithId } from '../crm/crm.helpers';
import { resolveCrmAccess, visibilityClause, type CrmAccess } from '../crm/crm-permissions.helper';
import { BookingsService } from '../bookings/bookings.service';
import { LEVEL_RANK, defaultScopesForRole, rankOf, type CanonicalModule } from '../../core/authority/module-vocabulary';

/**
 * V1-42b-UNDO-TENANT-SCOPE (V1-42 review SEC-V42-1): the module whose WRITE
 * scope an undo needs, keyed by the entity type that selects the undo writer
 * below (the action dispatcher registers each tool result as one of these,
 * action-dispatcher.service.ts inferEntityType). Every tool that registers an
 * invoice, the payment one (commerce_mark_invoice_paid) included, is undone
 * by CommerceService.undoInvoice: revenue.
 *
 * Deny by default: a type that is not listed here is refused to everyone.
 * Two registrable types are deliberately left out (pinned by the census in
 * test/undo-tenant-scope.integration.test.ts):
 *   task     undoTask writes the generic Task table by id, while every tool
 *            that registers a task creates a row of another table (ContactTask,
 *            ProjectTask, CallTask, ...) owned by different modules;
 *   message  undoMessage writes nothing a module scope could guard.
 */
export const UNDO_WRITE_SCOPE: Readonly<Record<string, CanonicalModule>> = Object.freeze({
  invoice: 'revenue',
  contact: 'crm',
  booking: 'bookings',
});

/** The module an undo of `entityType` needs write access to, or null (refused). */
export function undoWriteScopeFor(entityType: string): CanonicalModule | null {
  return Object.prototype.hasOwnProperty.call(UNDO_WRITE_SCOPE, entityType) ? UNDO_WRITE_SCOPE[entityType] : null;
}

/**
 * One answer for an unknown, expired-and-collected, and another tenant's undo
 * id, and for the undo of a contact the actor cannot see (SEC-V42B-1).
 */
const UNDO_NOT_FOUND = 'Undo window expired or action not found';

/**
 * The actor's membership and CRM access, read once per request: undo() checks
 * one record, the undo listing checks every record of the window with them.
 */
interface UndoActorLookups {
  membership?: Promise<{ role: string; permissionScopes: unknown } | null>;
  crmAccess?: Promise<CrmAccess>;
}

export interface UndoableAction {
  id: string;
  businessId: string;
  actionType: string;
  entityType: string;
  entityId: string;
  originalPayload: Record<string, any>;
  createdAt: Date;
  expiresAt?: Date;
  undoneAt?: Date;
  undoPayload?: Record<string, any>;
}

interface KeyUndoableActionRow {
  id: string;
  businessId: string;
  actionType: string;
  entityType: string;
  entityId: string;
  originalPayload: Prisma.JsonValue;
  undoPayload: Prisma.JsonValue | null;
  createdAt: Date;
  expiresAt: Date;
  undoneAt: Date | null;
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

@Injectable()
export class UndoService {
  private readonly logger = new Logger(UndoService.name);
  private readonly UNDO_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(AiExecutionLogService) private readonly executionLog: AiExecutionLogService,
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
  ) {}

  private toUndoableAction(row: KeyUndoableActionRow): UndoableAction {
    return {
      id: row.id,
      businessId: row.businessId,
      actionType: row.actionType,
      entityType: row.entityType,
      entityId: row.entityId,
      originalPayload: asRecord(row.originalPayload),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      ...(row.undoneAt ? { undoneAt: row.undoneAt } : {}),
      ...(row.undoPayload !== null ? { undoPayload: asRecord(row.undoPayload) } : {}),
    };
  }

  private getCommerce() {
    return this.moduleRef.get(CommerceService, { strict: false });
  }
  private getCrm() {
    return this.moduleRef.get(CrmService, { strict: false });
  }
  private getBookings() {
    return this.moduleRef.get(BookingsService, { strict: false });
  }

  /**
   * Register an action that was auto-executed, persisting it durably in
   * `key_undoable_actions` (RR-UNDO-DURABLE) so restarts and sibling replicas
   * share the 5-minute undo window.
   */
  async registerAction(params: {
    businessId: string;
    actionType: string;
    entityType: string;
    entityId: string;
    originalPayload: Record<string, any>;
    undoPayload?: Record<string, any>;
    actorUserId?: string;
  }): Promise<string> {
    const id = `undo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.UNDO_WINDOW_MS);

    await this.prisma.client.keyUndoableAction.create({
      data: {
        id,
        businessId: params.businessId,
        actionType: params.actionType,
        entityType: params.entityType,
        entityId: params.entityId,
        originalPayload: (params.originalPayload ?? {}) as Prisma.InputJsonValue,
        ...(params.undoPayload !== undefined
          ? { undoPayload: params.undoPayload as Prisma.InputJsonValue }
          : {}),
        ...(params.actorUserId !== undefined ? { actorUserId: params.actorUserId } : {}),
        createdAt: now,
        expiresAt,
      },
    });

    return id;
  }

  /**
   * Check if an action can be undone (within window and not already undone).
   * Reads durably from `key_undoable_actions` (RR-UNDO-DURABLE).
   */
  async canUndo(
    undoId: string,
    businessId?: string,
  ): Promise<{ canUndo: boolean; reason?: string; action?: UndoableAction }> {
    const row = await this.prisma.client.keyUndoableAction.findFirst({
      where: businessId !== undefined ? { id: undoId, businessId } : { id: undoId },
    });
    if (!row) {
      return { canUndo: false, reason: 'Undo window expired or action not found' };
    }
    if (row.undoneAt) {
      return { canUndo: false, reason: 'Action already undone' };
    }
    const nowMs = Date.now();
    if (row.expiresAt.getTime() <= nowMs || nowMs - row.createdAt.getTime() > this.UNDO_WINDOW_MS) {
      return { canUndo: false, reason: 'Undo window expired (5 minutes)' };
    }
    return { canUndo: true, action: this.toUndoableAction(row) };
  }

  /**
   * Undo a previously registered action.
   *
   * V1-42b-UNDO-TENANT-SCOPE (V1-42 review SEC-V42-1) & RR-UNDO-DURABLE.
   * Both undo routes (agent.controller.ts undoAction, ai.controller.ts
   * undoPlanStep) pass the tenant BusinessGuard admitted and req.user's id;
   * the undo id comes from the client. In this order, before anything is written:
   *   1. the record is resolved only inside `guardedBusinessId`: another
   *      business's id answers the same 404 as an unknown one;
   *   2. the actor must be a member of the record's business holding WRITE on
   *      the module of what is undone (UNDO_WRITE_SCOPE; ModuleScopeGuard's
   *      rule: the explicit scope map, else the role defaults). A platform
   *      SUPER_ADMIN who is not a member is refused (D-46), and an entity type
   *      with no mapping is refused to everyone;
   *   3. then the record is atomically claimed in Postgres via updateMany
   *      where { id, businessId, undoneAt: null, expiresAt: { gt: now } }
   *      requiring count === 1 (cross-instance SEC-V42B-2), and released if
   *      the writer fails so a retry may succeed.
   * Without `guardedBusinessId` (a caller outside a route) step 2 still binds
   * the actor to the record's business.
   */
  async undo(
    undoId: string,
    actorId: string | undefined,
    guardedBusinessId?: string,
  ): Promise<{ success: boolean; message: string; restored?: Record<string, any> }> {
    const row = await this.prisma.client.keyUndoableAction.findFirst({
      where: guardedBusinessId !== undefined ? { id: undoId, businessId: guardedBusinessId } : { id: undoId },
    });
    if (!row) {
      throw new NotFoundException(UNDO_NOT_FOUND);
    }
    const record = this.toUndoableAction(row);
    const userId = await this.assertActorMayUndo(record, actorId);

    // Atomic durable claim across processes (RR-UNDO-DURABLE / SEC-V42B-2).
    const claimTime = new Date();
    const claim = await this.prisma.client.keyUndoableAction.updateMany({
      where: {
        id: undoId,
        businessId: record.businessId,
        undoneAt: null,
        expiresAt: { gt: claimTime },
      },
      data: {
        undoneAt: claimTime,
        undoneBy: userId,
      },
    });
    if (claim.count !== 1) {
      const check = await this.canUndo(undoId, record.businessId);
      return { success: false, message: check.reason ?? 'Cannot undo' };
    }

    const releaseClaim = async (): Promise<void> => {
      try {
        await this.prisma.client.keyUndoableAction.updateMany({
          where: {
            id: undoId,
            businessId: record.businessId,
            undoneAt: claimTime,
            undoneBy: userId,
          },
          data: {
            undoneAt: null,
            undoneBy: null,
          },
        });
      } catch (releaseErr: unknown) {
        this.logger.error(
          `Failed to release undo claim for ${undoId}: ${releaseErr instanceof Error ? releaseErr.message : String(releaseErr)}`,
        );
      }
    };

    try {
      let restored: Record<string, unknown> | undefined;

      switch (record.entityType) {
        case 'invoice':
          restored = await this.undoInvoice(record);
          break;
        case 'contact':
          restored = await this.undoContact(record, userId);
          break;
        case 'booking':
          restored = await this.undoBooking(record);
          break;
        case 'task':
          restored = await this.undoTask(record);
          break;
        case 'message':
          restored = await this.undoMessage(record);
          break;
        default:
          await releaseClaim();
          return { success: false, message: `Undo not supported for entity type: ${record.entityType}` };
      }

      // Log the undo
      await this.executionLog.log({
        businessId: record.businessId,
        action: 'action.undone',
        toolName: undefined,
        mode: 'manual',
        actor: userId,
        userId,
        success: true,
        durationMs: 0,
        inputSummary: { undoId, entityType: record.entityType, entityId: record.entityId },
        outputSummary: { restored: restored ? 'yes' : 'no' },
      }).catch((logErr: unknown) => {
        __kfNfLogger.warn(
          `[undo.service] non-fatal executionLog error: ${logErr instanceof Error ? logErr.message : String(logErr)}`,
        );
      });

      this.events.emit('action.undone', {
        businessId: record.businessId,
        undoId,
        entityType: record.entityType,
        entityId: record.entityId,
        userId,
      });

      return { success: true, message: `${record.entityType} action undone successfully`, restored };
    } catch (err: unknown) {
      await releaseClaim();
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Undo failed for ${undoId}: ${message}`);
      return { success: false, message: `Undo failed: ${message}` };
    }
  }

  /**
   * The actor must hold WRITE on the module of what is undone, in the business
   * the record belongs to (step 2 of undo()), and, for a contact, pass the CRM
   * row rules (assertContactRowRules). Throws 403, or 404 for a contact the
   * actor cannot see; never writes. Returns the actor, who is the one the undo
   * is logged and announced for.
   */
  private async assertActorMayUndo(
    action: UndoableAction,
    actorId: string | undefined,
    lookups: UndoActorLookups = {},
  ): Promise<string> {
    if (!actorId) throw new ForbiddenException('Authentication required');
    const module = undoWriteScopeFor(action.entityType);
    if (!module) {
      throw new ForbiddenException(`Undo is not permitted for ${action.entityType} actions`);
    }
    lookups.membership ??= this.prisma.client.membership.findUnique({
      where: { userId_businessId: { userId: actorId, businessId: action.businessId } },
      select: { role: true, permissionScopes: true },
    });
    const membership = await lookups.membership;
    if (!membership) throw new ForbiddenException('Not a member of this business');
    const scopes: Record<string, string> =
      membership.permissionScopes && typeof membership.permissionScopes === 'object'
        ? (membership.permissionScopes as Record<string, string>)
        : defaultScopesForRole(membership.role);
    const level = scopes[module] || 'none';
    if (rankOf(level) < LEVEL_RANK.write) {
      throw new ForbiddenException(`Insufficient permissions: ${module} requires write access (you have ${level})`);
    }
    if (action.entityType === 'contact') {
      lookups.crmAccess ??= resolveCrmAccess(this.prisma, action.businessId, actorId);
      await this.assertContactRowRules(action, actorId, await lookups.crmAccess);
    }
    return actorId;
  }

  /**
   * SEC-V42B-1 / CR-V42b-1: crm:write is the module level; the contact row
   * rules are those of the CRM doors, through the same resolveCrmAccess and
   * visibilityClause. CrmService.undoContact (which takes no actor) decides at
   * write time, from the contact's activity, whether it soft-deletes the
   * contact or reverts it to LEAD, so the actor must pass both doors' rules:
   *   DELETE contacts/:contactId (softDeleteContact): crm_delete 'none' 403;
   *     outside the visibility clause 404; my book (crm_view 'owned') and not
   *     the owner 404; crm_delete 'owned' and not the owner 403;
   *   PATCH contacts/:contactId (assertCanEditContact): crm_edit 'none' 403;
   *     crm_edit 'owned' and neither the owner nor shared with 403.
   * The refusals that depend on no record come first. A contact the actor
   * cannot see answers the 404 of an unknown undo id. OWNER and SUPER_ADMIN
   * (members: a non-member was refused above) reach every contact.
   */
  private async assertContactRowRules(action: UndoableAction, actorId: string, access: CrmAccess): Promise<void> {
    if (access.isOwner || access.isSuperAdmin) return;
    if (access.deleteScope === 'none') throw new ForbiddenException('You do not have permission to delete contacts');
    if (access.editScope === 'none') throw new ForbiddenException('You do not have permission to edit contacts');
    const where: Prisma.ContactWhereInput = { ...contactWhereWithId(action.businessId, action.entityId) };
    const visClause = visibilityClause(access, actorId);
    if (visClause) where.AND = [visClause as Prisma.ContactWhereInput];
    const contact = await this.prisma.client.contact.findFirst({
      where,
      select: { ownerId: true, shares: { where: { userId: actorId }, select: { id: true } } },
    });
    if (!contact) throw new NotFoundException(UNDO_NOT_FOUND);
    const owns = contact.ownerId === actorId;
    if (!access.viewAll && !owns) throw new NotFoundException(UNDO_NOT_FOUND);
    if (access.deleteScope === 'owned' && !owns) throw new ForbiddenException('You can only delete contacts you own');
    if (access.editScope === 'owned' && !owns && contact.shares.length === 0) {
      throw new ForbiddenException('You can only edit contacts you own');
    }
  }

  /**
   * SEC-V42B-3: the undoable actions of `businessId` that `actorId` may undo,
   * by the rule undo() applies (assertActorMayUndo). A record of a module the
   * actor holds below write, a contact they cannot see or may not both delete
   * and edit, and an entity type refused to everyone are left out.
   */
  async getUndoableActionsFor(businessId: string, actorId: string): Promise<UndoableAction[]> {
    const lookups: UndoActorLookups = {};
    const permitted: UndoableAction[] = [];
    for (const action of await this.getRecentActions(businessId)) {
      try {
        await this.assertActorMayUndo(action, actorId, lookups);
        permitted.push(action);
      } catch (err) {
        if (!(err instanceof HttpException)) throw err;
      }
    }
    return permitted;
  }

  /**
   * Get recent undoable actions for a business from `key_undoable_actions`.
   */
  async getRecentActions(businessId: string): Promise<UndoableAction[]> {
    const now = new Date();
    const rows = await this.prisma.client.keyUndoableAction.findMany({
      where: {
        businessId,
        undoneAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toUndoableAction(row));
  }

  private async undoInvoice(action: UndoableAction): Promise<Record<string, any>> {
    const result = await this.getCommerce().undoInvoice(action.entityId, action.businessId);
    return { id: result.id, status: result.status };
  }

  private async undoContact(action: UndoableAction, actorId?: string): Promise<Record<string, any>> {
    const result = await this.getCrm().undoContact({
      businessId: action.businessId,
      contactId: action.entityId,
      ...(actorId ? { actorId } : {}),
    });
    return { id: result.id, status: result.status };
  }

  private async undoBooking(action: UndoableAction): Promise<Record<string, any>> {
    const booking = await this.prisma.client.booking.findUnique({
      where: { id: action.entityId },
      select: { id: true, status: true },
    });

    if (!booking) {
      throw new Error('Booking not found');
    }

    if (booking.status === 'PENDING') {
      await this.getBookings().updateBookingStatus(action.businessId, action.entityId, 'CANCELLED');
      return { id: action.entityId, status: 'cancelled' };
    }

    throw new Error('Cannot undo booking that is already confirmed or completed');
  }

  private async undoTask(action: UndoableAction): Promise<Record<string, any>> {
    // Task model may not support soft delete — try to update status instead
    try {
      await (this.prisma.client as any).task.update({
        where: { id: action.entityId },
        data: { deletedAt: new Date() },
      });
    } catch (__nfErr) { __kfNfLogger.warn(`[undo.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      await (this.prisma.client as any).task.update({
        where: { id: action.entityId },
        data: { status: 'CANCELLED' },
      });
    }
    return { id: action.entityId, status: 'deleted' };
  }

  private async undoMessage(action: UndoableAction): Promise<Record<string, any>> {
    // Messages typically can't be unsent, but we can mark them as retracted
    return { id: action.entityId, status: 'noted_for_review' };
  }
}
