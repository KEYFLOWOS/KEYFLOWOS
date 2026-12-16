import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  GENESIS_MISSION_STATE_MACHINE,
  decomposeMissionDag,
  type GenesisPacketEvent,
  type GenesisPacketState,
  type GenesisTransitionContext,
  type MissionPacketNode,
  type SagaStepDefinition,
} from '@keyflow/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  DeterministicRuntimeService,
  type PrismaSagaAndIdempotencyClient,
} from './phase-b-runtime.service';

export interface GenesisPacketLedgerEntry {
  packetId: string;
  state: GenesisPacketState;
  revision: number;
  fencingToken: number;
  leaseHolder: string | null;
  leaseExpiresAt: string | null;
  dependsOn: string[];
  settingsHash: string;
  history: Array<{
    at: string;
    actorId: string;
    fencingToken: number;
    from: GenesisPacketState;
    event: GenesisPacketEvent;
    to: GenesisPacketState;
  }>;
}

export interface GenesisMissionRecord {
  missionId: string;
  businessId: string;
  orderedPacketIds: string[];
  packets: Record<string, GenesisPacketLedgerEntry>;
  createdAt: string;
  updatedAt: string;
}

function missionKey(missionId: string): string {
  return `genesis-mission:${missionId}`;
}

/**
 * KEY GENESIS (KG-05 / RD-017 / RD-020 / RD-021) — Durable Mission Decomposition,
 * Monotonic Fencing Leases, D-380 Settings-Hash Guard & E02 Crash-Recovery Orchestrator.
 *
 * Consolidates directly onto existing Prisma IdempotencyKey + SagaExecution + SagaStep
 * tables via DeterministicRuntimeService — zero duplicate coordination tables.
 */
@Injectable()
export class GenesisMissionOrchestratorService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DeterministicRuntimeService)
    private readonly deterministicRuntime: DeterministicRuntimeService,
  ) {}

  async createMission(params: {
    businessId: string;
    missionId: string;
    packets: readonly MissionPacketNode[];
    settings: Readonly<Record<string, unknown>>;
  }): Promise<GenesisMissionRecord> {
    const dag = decomposeMissionDag(params.packets);
    if (!dag.valid) {
      throw new BadRequestException({
        code: 'INVALID_MISSION_DAG',
        errors: dag.errors,
      });
    }

    const nowIso = new Date().toISOString();
    const packetsMap: Record<string, GenesisPacketLedgerEntry> = {};
    for (const pkt of params.packets) {
      packetsMap[pkt.packetId] = {
        packetId: pkt.packetId,
        state: 'CHARACTERIZING',
        revision: 1,
        fencingToken: 0,
        leaseHolder: null,
        leaseExpiresAt: null,
        dependsOn: [...pkt.dependsOn],
        settingsHash: this.deterministicRuntime.computeLoopSettingsHash(
          params.businessId,
          `${params.missionId}:${pkt.packetId}`,
          params.settings,
        ),
        history: [],
      };
    }

    const record: GenesisMissionRecord = {
      missionId: params.missionId,
      businessId: params.businessId,
      orderedPacketIds: dag.orderedPacketIds,
      packets: packetsMap,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const key = missionKey(params.missionId);
    const existing = await this.prisma.client.idempotencyKey.findUnique({
      where: { businessId_idempotencyKey: { businessId: params.businessId, idempotencyKey: key } },
    });
    if (existing) {
      throw new ConflictException(`Mission "${params.missionId}" already exists`);
    }

    await this.prisma.client.idempotencyKey.create({
      data: {
        businessId: params.businessId,
        idempotencyKey: key,
        status: 'active',
        requestHash: params.missionId,
        response: record as unknown as Prisma.InputJsonValue,
      },
    });

    return record;
  }

  async getMission(businessId: string, missionId: string): Promise<GenesisMissionRecord> {
    const row = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: missionKey(missionId),
        },
      },
    });
    if (!row?.response) {
      throw new NotFoundException(`Mission "${missionId}" not found`);
    }
    return row.response as unknown as GenesisMissionRecord;
  }

  /**
   * Single-winner monotonic fencing lease claim (RD-020).
   * Rejects concurrent contenders while an active lease is unexpired.
   * Reclaims expired leases with strictly higher fencingToken.
   */
  async claimPacketLease(params: {
    businessId: string;
    missionId: string;
    packetId: string;
    actorId: string;
    leaseTtlMs: number;
    nowMs?: number;
  }): Promise<{ fencingToken: number; revision: number; leaseExpiresAt: string }> {
    const nowMs = params.nowMs ?? Date.now();
    const key = missionKey(params.missionId);

    return this.prisma.client.$transaction(async (tx) => {
      // Lock the mission row in PostgreSQL so two concurrent claimants strictly serialize.
      const rows = await tx.$queryRaw<Array<{ response: unknown }>>`
        SELECT response FROM "idempotency_keys"
        WHERE "business_id" = ${params.businessId} AND "idempotency_key" = ${key}
        FOR UPDATE
      `;
      if (!rows.length || !rows[0].response) {
        throw new NotFoundException(`Mission "${params.missionId}" not found`);
      }

      const mission = rows[0].response as GenesisMissionRecord;
      const pkt = mission.packets[params.packetId];
      if (!pkt) {
        throw new NotFoundException(`Packet "${params.packetId}" not found in mission "${params.missionId}"`);
      }

      const activeExpiryMs = pkt.leaseExpiresAt ? Date.parse(pkt.leaseExpiresAt) : 0;
      if (pkt.leaseHolder && activeExpiryMs > nowMs && pkt.leaseHolder !== params.actorId) {
        throw new ConflictException({
          code: 'LEASE_ALREADY_HELD',
          message: `Packet "${params.packetId}" is currently leased by "${pkt.leaseHolder}" until ${pkt.leaseExpiresAt}`,
          leaseHolder: pkt.leaseHolder,
          leaseExpiresAt: pkt.leaseExpiresAt,
        });
      }

      const nextToken = pkt.fencingToken + 1;
      const nextRevision = pkt.revision + 1;
      const leaseExpiresAt = new Date(nowMs + Math.max(1000, params.leaseTtlMs)).toISOString();

      pkt.fencingToken = nextToken;
      pkt.revision = nextRevision;
      pkt.leaseHolder = params.actorId;
      pkt.leaseExpiresAt = leaseExpiresAt;
      mission.updatedAt = new Date(nowMs).toISOString();

      await tx.idempotencyKey.update({
        where: { businessId_idempotencyKey: { businessId: params.businessId, idempotencyKey: key } },
        data: { response: mission as unknown as Prisma.InputJsonValue },
      });

      return { fencingToken: nextToken, revision: nextRevision, leaseExpiresAt };
    });
  }

  /**
   * Executes durable mission saga steps with fencing-token validation,
   * D-380 settings-hash tamper check, and E02 crash-resume / LIFO compensation.
   */
  async executeFencedSaga(params: {
    businessId: string;
    missionId: string;
    packetId: string;
    actorId: string;
    fencingToken: number;
    currentSettings: Readonly<Record<string, unknown>>;
    steps: readonly SagaStepDefinition[];
  }) {
    const mission = await this.getMission(params.businessId, params.missionId);
    const pkt = mission.packets[params.packetId];
    if (!pkt) {
      throw new NotFoundException(`Packet "${params.packetId}" not found`);
    }
    if (pkt.fencingToken !== params.fencingToken || pkt.leaseHolder !== params.actorId) {
      throw new ConflictException({
        code: 'STALE_FENCING_TOKEN',
        message: `Stale fencing token (expected token=${pkt.fencingToken}, holder=${pkt.leaseHolder}; got token=${params.fencingToken}, actor=${params.actorId})`,
      });
    }

    // D-380: verify loop/mission settings have not been silently tampered with mid-run
    const liveSettingsHash = this.deterministicRuntime.computeLoopSettingsHash(
      params.businessId,
      `${params.missionId}:${params.packetId}`,
      params.currentSettings,
    );
    if (liveSettingsHash !== pkt.settingsHash) {
      throw new ForbiddenException({
        code: 'LOOP_SETTINGS_TAMPERED',
        message: `D-380: Mission packet "${params.packetId}" settingsHash mismatch; halting execution fail-closed.`,
      });
    }

    const runner = this.deterministicRuntime.createPrismaSagaRunner(
      this.prisma.client as unknown as PrismaSagaAndIdempotencyClient,
    );

    const sagaId = `genesis:${params.missionId}:${params.packetId}`;
    return runner.run({
      sagaId,
      businessId: params.businessId,
      sagaType: 'KEY_GENESIS_PACKET',
      context: {
        missionId: params.missionId,
        packetId: params.packetId,
        actorId: params.actorId,
        fencingToken: params.fencingToken,
      },
      steps: params.steps,
    });
  }

  /**
   * Transitions a packet state through E01 GENESIS_MISSION_STATE_MACHINE
   * with strict fencing-token validation.
   */
  async transitionPacketState(params: {
    businessId: string;
    missionId: string;
    packetId: string;
    actorId: string;
    fencingToken: number;
    event: GenesisPacketEvent;
    context?: GenesisTransitionContext;
  }): Promise<GenesisPacketLedgerEntry> {
    const key = missionKey(params.missionId);
    const nowIso = new Date().toISOString();

    return this.prisma.client.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ response: unknown }>>`
        SELECT response FROM "idempotency_keys"
        WHERE "business_id" = ${params.businessId} AND "idempotency_key" = ${key}
        FOR UPDATE
      `;
      if (!rows.length || !rows[0].response) {
        throw new NotFoundException(`Mission "${params.missionId}" not found`);
      }

      const mission = rows[0].response as GenesisMissionRecord;
      const pkt = mission.packets[params.packetId];
      if (!pkt) {
        throw new NotFoundException(`Packet "${params.packetId}" not found`);
      }
      if (pkt.fencingToken !== params.fencingToken || pkt.leaseHolder !== params.actorId) {
        throw new ConflictException({
          code: 'STALE_FENCING_TOKEN',
          message: `Stale fencing token for "${params.packetId}"`,
        });
      }

      const res = GENESIS_MISSION_STATE_MACHINE.transition(
        pkt.state,
        params.event,
        params.context ?? {},
      );
      if (!res.allowed) {
        throw new ForbiddenException({
          code: res.code,
          message: `E01 transition denied (${pkt.state} --[${params.event}]-->): ${res.reason}`,
        });
      }

      pkt.history.push({
        at: nowIso,
        actorId: params.actorId,
        fencingToken: params.fencingToken,
        from: pkt.state,
        event: params.event,
        to: res.to,
      });
      pkt.state = res.to;
      pkt.revision += 1;
      mission.updatedAt = nowIso;

      await tx.idempotencyKey.update({
        where: { businessId_idempotencyKey: { businessId: params.businessId, idempotencyKey: key } },
        data: { response: mission as unknown as Prisma.InputJsonValue },
      });

      return pkt;
    });
  }
}
