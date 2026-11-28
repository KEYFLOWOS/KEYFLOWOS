import { Controller, Inject, Param, Req, Sse, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { canReadRealtimeEvent, RealtimeService } from './realtime.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { PrismaService } from '../../core/prisma/prisma.service';
import { readersModuleSight } from '../key-cortex/key-cortex-prompt-context.service';

@Controller('realtime')
@UseGuards(AuthGuard, BusinessGuard)
export class RealtimeController {
  constructor(
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Sse('businesses/:businessId/events')
  events(
    @Param('businessId') businessId: string,
    @Req() req?: { user?: { id?: unknown } },
  ): Observable<MessageEvent> {
    const reader =
      typeof req?.user?.id === 'string' && req.user.id.trim().length > 0
        ? req.user.id.trim()
        : null;
    return this.realtime.streamForBusiness(businessId, async (event) => {
      const sight = await readersModuleSight(
        this.prisma,
        businessId,
        reader,
        undefined,
        'realtimeStream',
      );
      return canReadRealtimeEvent(event, sight);
    });
  }
}
