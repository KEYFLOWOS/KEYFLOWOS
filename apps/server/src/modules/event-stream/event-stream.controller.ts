import { Controller, Inject, Param, Req, Sse, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { PrismaService } from '../../core/prisma/prisma.service';
import { readersModuleSight } from '../key-cortex/key-cortex-prompt-context.service';
import { canReadStreamEvent, EventStreamService, StreamEnvelope } from './event-stream.service';

@Controller()
@UseGuards(AuthGuard, BusinessGuard)
export class EventStreamController {
  constructor(
    @Inject(EventStreamService) private readonly stream: EventStreamService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Sse('businesses/:businessId/events/stream')
  streamEvents(
    @Param('businessId') businessId: string,
    @Req() req?: { user?: { id?: unknown } },
  ): Observable<StreamEnvelope> {
    const reader =
      typeof req?.user?.id === 'string' && req.user.id.trim().length > 0
        ? req.user.id.trim()
        : null;
    const { observable } = this.stream.subscribe(businessId, async (envelope) => {
      const sight = await readersModuleSight(
        this.prisma,
        businessId,
        reader,
        undefined,
        'eventStream',
      );
      return canReadStreamEvent(envelope, sight);
    });
    return observable;
  }
}
