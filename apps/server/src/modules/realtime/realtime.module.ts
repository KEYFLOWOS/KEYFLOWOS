import { Module, Global } from '@nestjs/common';
import { REALTIME_PORT } from '../../core/ports/realtime.port';
import { RealtimeService } from './realtime.service';
import { RealtimeController } from './realtime.controller';

@Global()
@Module({
  providers: [
    RealtimeService,
    { provide: REALTIME_PORT, useExisting: RealtimeService },
  ],
  controllers: [RealtimeController],
  exports: [RealtimeService, REALTIME_PORT],
})
export class RealtimeModule {}
