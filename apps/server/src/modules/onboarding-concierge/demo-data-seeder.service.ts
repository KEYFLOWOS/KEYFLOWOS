import { Injectable, Inject, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

export interface DemoSeedResult {
  contactId: string;
  invoiceId: string;
  invoiceNumber: string;
}

/** @deprecated Compatibility type retained for historical audit references (D-84); demo seeding is removed (FU-L-030). */
export interface OwnerDemoSeedResult extends DemoSeedResult {
  alreadySeeded: boolean;
}

/** @deprecated Compatibility type retained for historical audit references (D-84); demo seeding is removed (FU-L-030). */
export interface DemoSeedActor {
  id?: string;
  role?: string;
}

/** 403 code retained for compatibility with historical audit references (D-84). */
export const DEMO_SEED_OWNER_ONLY = 'DEMO_SEED_OWNER_ONLY';
/** 409 code retained for compatibility with historical audit references. */
export const DEMO_SEED_CONFLICT = 'DEMO_SEED_CONFLICT';

/**
 * DEMO-SEED-DOOR-REMOVE (FU-L-030, owner ruling D-157, RND-C packet 6):
 * Demo data seeding has been removed from KEYFLOW OS — all routes, UI doors,
 * and database write paths are gone.
 *
 * Default KEEP (RND-C): this injectable class and its `seedDemoData` signature
 * are retained with no write paths and no live callers so Release 0 bound unit
 * suites (`onboarding-concierge.service.spec.ts`) remain untouched and green.
 */
@Injectable()
export class DemoDataSeederService {
  constructor(@Optional() @Inject(PrismaService) private readonly prisma?: PrismaService) {
    void this.prisma;
  }

  seedDemoData(businessId: string): Promise<DemoSeedResult>;
  seedDemoData(businessId: string, tx: PrismaTx): Promise<DemoSeedResult | null>;
  async seedDemoData(businessId: string, _tx?: PrismaTx): Promise<DemoSeedResult | null> {
    void businessId;
    void _tx;
    throw new NotFoundException('Demo data seeding has been removed.');
  }
}
