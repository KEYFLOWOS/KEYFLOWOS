import { Module } from '@nestjs/common';
import { StreamHubBridgeController } from './stream-hub-bridge.controller';
import { StreamHubBridgeService } from './stream-hub-bridge.service';

@Module({
  controllers: [StreamHubBridgeController],
  providers: [StreamHubBridgeService],
  exports: [StreamHubBridgeService],
})
export class StreamHubBridgeModule {}
