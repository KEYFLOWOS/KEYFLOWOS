import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { BLUEPRINT_INTEGRITY_PORT, type BlueprintIntegrityPort } from '../ports/platform-ports';
import { PrismaService } from '../prisma/prisma.service';
import { runForTenant } from '../tenant/tenant-context';
import { genomeReaderReadsRevenue } from './genome-reader-revenue';
import type { DnaSectionKey } from '../blueprint/blueprint.types';

@Injectable()
export class GenomeGateGuard implements CanActivate {
  constructor(
    @Optional() @Inject(BLUEPRINT_INTEGRITY_PORT) private readonly blueprint?: BlueprintIntegrityPort,
    // FU-GENOME-EVOLUTION-SURFACES (D-233): to name the integrity only to a revenue reader. Optional so every existing
    // construction keeps working; without it the integrity is left out (fail closed).
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
    @Inject(ModuleRef) private readonly moduleRef?: ModuleRef,
  ) {}

  private async resolveBlueprint(): Promise<BlueprintIntegrityPort | undefined> {
    if (this.blueprint) return this.blueprint;
    if (!this.moduleRef) return undefined;
    try {
      const viaPort = this.moduleRef.get<BlueprintIntegrityPort>(BLUEPRINT_INTEGRITY_PORT, { strict: false });
      if (viaPort) return viaPort;
    } catch (err) {
      void err; // Fall through to concrete class lookup for isolated TestingModules.
    }
    try {
      const { BlueprintService } = await import('../../modules/blueprint/blueprint.service');
      return this.moduleRef.get<BlueprintIntegrityPort>(BlueprintService, { strict: false });
    } catch (err) {
      void err;
      return undefined;
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const businessId = request.params.businessId ?? request.params.business_id;

    if (!businessId || typeof businessId !== 'string' || !businessId.trim()) {
      throw new ForbiddenException('Missing businessId');
    }

    const blueprint = await this.resolveBlueprint();
    if (!blueprint) {
      throw new ForbiddenException('Blueprint integrity service unavailable');
    }

    return runForTenant(businessId, async () => {
      const result = await blueprint.calculateGenomeIntegrity(businessId);
      if (result.threePillarMinimumMet) {
        return true;
      }

      const pillarKeys: DnaSectionKey[] = ['founder', 'business', 'market'];
      const missingPillars = pillarKeys.filter((key) => result.genomeDnaScores[key] < 50);

      // FU-GENOME-EVOLUTION-SURFACES (D-233): the integrity is a composite that weights the financial and sales DNA; the
      // refusal names it only to a reader with revenue read (ModuleScopeGuard's reading). The missing pillars (founder,
      // business, market) are not money sections and stay.
      const user = request.user as { id?: string; role?: string } | undefined;
      const readsRevenue = this.prisma && user?.id
        ? await genomeReaderReadsRevenue(this.prisma, businessId, { id: user.id, role: user.role }).catch(() => false)
        : false;
      throw new ForbiddenException({
        code: 'GENOME_GATE_BLOCKED',
        message: 'Three-Pillar Minimum not met. Complete Founder, Business, and Market DNA to unlock this action.',
        ...(readsRevenue ? { genomeIntegrity: result.genomeIntegrity } : {}),
        missingPillars,
      });
    });
  }
}
