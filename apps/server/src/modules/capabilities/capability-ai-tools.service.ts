import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  allocateLotsFefo,
  computeCommissionSplit,
  computeSplitPayerAllocation,
  convertUom,
  evaluateCadenceSchedule,
  evaluateMembershipStanding,
  filterCredentialedWorkers,
  listIndustryArchetypePacks,
  scanLotExpiryAlerts,
  solveDispatchSchedule,
  SplitPayerDuesInputError,
  summarizeContinuingEducation,
  type AssociationMemberRecord,
  type CadenceRule,
  type CadenceTargetRecord,
  type CommissionSplitInput,
  type ContinuingEdRecord,
  type DispatchJob,
  type DispatchWorker,
  type InventoryLotRecord,
  type SplitPayerRule,
  type StaffCredentialRecord,
  type UomConversionRule,
} from '@keyflow/shared';
import { isBusinessOwnerMember, type OwnerActor } from '../../core/auth/business-owner';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { businessTimeZone } from './membership.service';

/**
 * ATLAS-E4 (PR 709 review): the split-payer / dues engine refuses bad input with a typed error;
 * KEY gets a refusal it can read ({ error: { code, message } }) instead of an exception.
 */
function toolInputRefusal<T>(run: () => T): T | { error: { code: string; message: string } } {
  try {
    return run();
  } catch (err) {
    if (err instanceof SplitPayerDuesInputError) return { error: { code: err.code, message: err.message } };
    throw err;
  }
}

export type CapabilityAiToolName =
  | 'cap_workspace_state_summary'
  | 'cap_list_archetype_packs'
  | 'cap_non_phi_check'
  | 'cap_fefo_allocate'
  | 'cap_fefo_consume_persisted'
  | 'cap_uom_convert'
  | 'cap_cadence_evaluate'
  | 'cap_credential_dispatch'
  | 'cap_commission_split'
  | 'cap_split_payer_calculate'
  | 'cap_association_standing';

export interface CapabilityAiToolDefinition {
  name: CapabilityAiToolName;
  description: string;
  mutating: boolean;
  manualEquivalentRoute: string;
  requiredScope: { module: 'operations' | 'revenue'; action: 'read' | 'write' };
}

export const CAPABILITY_AI_TOOL_DEFINITIONS: readonly CapabilityAiToolDefinition[] = [
  {
    name: 'cap_workspace_state_summary',
    description:
      'Inspect persisted workspace capability state, FEFO lot expiry alerts, overdue recall/PM/warranty cadences, expiring credentials, and lapsed memberships.',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_list_archetype_packs',
    description:
      'List all D-388 declarative industry capability packs and their compliance modes (STANDARD vs NON_PHI_PRACTICE).',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_non_phi_check',
    description:
      'Deterministically verify whether a text or JSON payload complies with the workspace Non-PHI boundary.',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_fefo_allocate',
    description:
      'Run zero-AI First-Expired-First-Out (FEFO) lot allocation and expiry alert scanning (automatically quarantining expired lots).',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_fefo_consume_persisted',
    description:
      'Atomically allocate and decrement persisted workspace inventory lots in strict FEFO order.',
    mutating: true,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'write' },
  },
  {
    name: 'cap_uom_convert',
    description:
      'Convert exact inventory quantities across multi-hop units of measure (e.g. CASE -> BOX -> EACH).',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_cadence_evaluate',
    description:
      'Evaluate recall, preventive maintenance, calibration, rebooking, or membership renewal cadences into prioritized OVERDUE/DUE/UPCOMING queues.',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_credential_dispatch',
    description:
      'Filter staff by valid non-expired licenses/credentials and compute optimal dispatch job assignments.',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
  {
    name: 'cap_commission_split',
    description:
      'Compute penny-exact minor-unit provider vs. house commission/chair splits (zero floating-point drift).',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'revenue', action: 'read' },
  },
  {
    name: 'cap_split_payer_calculate',
    description:
      'Compute penny-exact minor-unit split-payer invoice allocation (insurer/corporate/warranty primary + client co-pay with deductible & cap).',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'revenue', action: 'read' },
  },
  {
    name: 'cap_association_standing',
    description:
      'Evaluate association membership dues standing (ACTIVE/GRACE_PERIOD/LAPSED/SUSPENDED), voting eligibility, and deduplicated CE/CME credits.',
    mutating: false,
    manualEquivalentRoute: '/app/settings/compliance',
    requiredScope: { module: 'operations', action: 'read' },
  },
] as const;

/**
 * Deterministic KEY AI Tool Executor for Reusable Horizontal Capability Engines (LC-D57 Stage 2D).
 *
 * Guarantees zero LLM arithmetic/date/compliance hallucination: KEY passes structured tool
 * arguments and this service executes pure deterministic `@keyflow/shared` engines +
 * `WorkspaceCapabilityStoreService` under `NonPhiBoundaryService` enforcement.
 */
@Injectable()
export class CapabilityAiToolsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhiBoundary: NonPhiBoundaryService,
    @Inject(WorkspaceCapabilityStoreService)
    private readonly store: WorkspaceCapabilityStoreService,
  ) {}

  private async assertCapabilitiesOwner(businessId: string, actor?: OwnerActor): Promise<void> {
    if (!actor?.id) throw new UnauthorizedException('Authentication required');
    if (actor.role === 'SUPER_ADMIN') return;
    if (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id)) return;
    throw new ForbiddenException({
      code: 'BUSINESS_PROFILE_OWNER_ONLY',
      message: 'Only the business owner can mutate persisted capability state via KEY AI tools.',
    });
  }

  listDefinitions(): readonly CapabilityAiToolDefinition[] {
    return CAPABILITY_AI_TOOL_DEFINITIONS;
  }

  async execute(
    businessId: string,
    toolName: CapabilityAiToolName,
    args: Record<string, unknown> = {},
    actor?: OwnerActor,
  ): Promise<unknown> {
    const asOf = typeof args.asOfIso === 'string' ? new Date(args.asOfIso) : new Date();

    switch (toolName) {
      case 'cap_workspace_state_summary':
        return this.store.getDashboardSummary(businessId, asOf);

      case 'cap_list_archetype_packs':
        return { packs: listIndustryArchetypePacks() };

      case 'cap_non_phi_check': {
        const mode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
          this.prisma.client,
          businessId,
        );
        return this.nonPhiBoundary.inspect(args.payload ?? {}, mode);
      }

      case 'cap_fefo_allocate': {
        const lots = Array.isArray(args.lots)
          ? (args.lots as InventoryLotRecord[])
          : (await this.store.getState(businessId)).state.inventoryLots;
        const sku = String(args.sku ?? '');
        const requestedQty = Number(args.requestedQty ?? 0);
        return {
          allocation: allocateLotsFefo(lots, sku, requestedQty, asOf),
          expiryAlerts: scanLotExpiryAlerts(lots, asOf),
        };
      }

      case 'cap_fefo_consume_persisted': {
        await this.assertCapabilitiesOwner(businessId, actor);
        const sku = String(args.sku ?? '');
        const requestedQty = Number(args.requestedQty ?? 0);
        return this.store.consumeLotsFefo(businessId, sku, requestedQty, asOf);
      }

      case 'cap_uom_convert': {
        const rules = Array.isArray(args.rules)
          ? (args.rules as UomConversionRule[])
          : (await this.store.getState(businessId)).state.uomRules;
        return convertUom(
          Number(args.quantity ?? 0),
          String(args.fromUnit ?? ''),
          String(args.toUnit ?? ''),
          rules,
        );
      }

      case 'cap_cadence_evaluate': {
        const state = (await this.store.getState(businessId)).state;
        const records = Array.isArray(args.records)
          ? (args.records as CadenceTargetRecord[])
          : state.cadenceRecords;
        const rules = Array.isArray(args.rules)
          ? (args.rules as CadenceRule[])
          : state.cadenceRules;
        return { actions: evaluateCadenceSchedule(records, rules, asOf) };
      }

      case 'cap_credential_dispatch': {
        const state = (await this.store.getState(businessId)).state;
        const workers = (args.workers as DispatchWorker[]) ?? [];
        const jobs = (args.jobs as DispatchJob[]) ?? [];
        const credentials = Array.isArray(args.credentials)
          ? (args.credentials as StaffCredentialRecord[])
          : state.staffCredentials;
        const requiredCodes = (args.requiredCodes as string[]) ?? [];
        const gated = filterCredentialedWorkers(workers, credentials, requiredCodes, asOf);
        return {
          excludedWorkers: gated.excluded,
          schedule: solveDispatchSchedule(gated.eligibleWorkers, jobs),
        };
      }

      case 'cap_commission_split':
        return computeCommissionSplit(args as unknown as CommissionSplitInput);

      case 'cap_split_payer_calculate':
        return toolInputRefusal(() =>
          computeSplitPayerAllocation(Number(args.totalMinor ?? 0), args.rule as SplitPayerRule),
        );

      case 'cap_association_standing': {
        const member = args.member as AssociationMemberRecord;
        // ATLAS-E4 (AC-8, PR 709 review): standing on the business's calendar date.
        const timeZone = await businessTimeZone(this.prisma, businessId);
        return toolInputRefusal(() => {
          const standing = evaluateMembershipStanding(member, asOf, Number(args.graceDays ?? 30), { timeZone });
          const continuingEducation =
            args.includeContinuingEd && args.cycleStartIso && args.cycleEndIso
              ? summarizeContinuingEducation(
                  member.memberId,
                  (args.continuingEdRecords as ContinuingEdRecord[]) ?? [],
                  new Date(String(args.cycleStartIso)),
                  new Date(String(args.cycleEndIso)),
                  Number(args.requiredCredits ?? 0),
                )
              : null;
          return { standing, continuingEducation };
        });
      }
    }
  }
}
