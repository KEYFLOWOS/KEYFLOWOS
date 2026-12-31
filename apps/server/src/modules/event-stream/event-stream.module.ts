import { Module } from '@nestjs/common';
import { EventStreamService } from './event-stream.service';
import { EventStreamController } from './event-stream.controller';
import { RedisModule } from '../../core/redis/redis.module';

@Module({
  imports: [RedisModule],
  providers: [EventStreamService],
  controllers: [EventStreamController],
  exports: [EventStreamService],
})
export class EventStreamModule {}
