import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SyncEngineService } from './sync-engine.service';
import { ExternalObjectMapRepository } from './external-object-map.repository';
import {
  GoogleCalendarSyncAdapter,
  GoogleContactsSyncAdapter,
  ShopifySyncAdapter,
  StripeSyncAdapter,
} from './adapters/provider-sync-adapters';
import {
  LIVE_PULL_SYNC_PROVIDERS,
  WEBHOOK_ONLY_PROVIDERS,
  resolveProviderSyncCapability,
} from '../../../core/connectors/sync-capability';
export {
  LIVE_PULL_SYNC_PROVIDERS,
  WEBHOOK_ONLY_PROVIDERS,
  resolveProviderSyncCapability,
};

/**
 * Registers the 4 production HTTP-backed UH-02 pull sync adapters onto
 * `SyncEngineService` during NestJS module initialization, keeping bare
 * `new SyncEngineService()` fail-closed for unregistered providers (P446-STUB-04).
 */
@Injectable()
export class SyncAdapterRegistrarService implements OnModuleInit {
  private readonly logger = new Logger(SyncAdapterRegistrarService.name);

  constructor(
    @Inject(SyncEngineService) private readonly syncEngine: SyncEngineService,
    @Inject(ExternalObjectMapRepository) private readonly mapRepo: ExternalObjectMapRepository,
  ) {}

  onModuleInit(): void {
    this.registerAll();
  }

  registerAll(): readonly string[] {
    this.syncEngine.registerAdapter('google_calendar', new GoogleCalendarSyncAdapter(this.mapRepo));
    this.syncEngine.registerAdapter('google_contacts', new GoogleContactsSyncAdapter(this.mapRepo));
    this.syncEngine.registerAdapter('stripe', new StripeSyncAdapter(this.mapRepo));
    this.syncEngine.registerAdapter('shopify', new ShopifySyncAdapter(this.mapRepo));
    const keys = [...LIVE_PULL_SYNC_PROVIDERS];
    this.logger.log(`Registered ${keys.length} live UH-02 pull sync adapters: ${keys.join(', ')}`);
    return keys;
  }
}
