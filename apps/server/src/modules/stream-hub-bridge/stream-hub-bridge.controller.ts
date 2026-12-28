import { Body, Controller, Get, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { AskStreamHubDto } from './ask-stream-hub.dto';
import { StreamHubBridgeService } from './stream-hub-bridge.service';

@Controller('stream-hub')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class StreamHubBridgeController {
  constructor(
    @Inject(StreamHubBridgeService)
    private readonly bridge: StreamHubBridgeService,
  ) {}

  @Get('businesses/:businessId/status')
  @RequireModuleScope('settings', 'read')
  getStatus(@Param('businessId') _businessId: string) {
    return this.bridge.getStatus();
  }

  @Get('businesses/:businessId/vitals')
  @RequireModuleScope('settings', 'read')
  getVitals(@Param('businessId') _businessId: string) {
    return this.bridge.getVitals();
  }

  @Get('businesses/:businessId/sources')
  @RequireModuleScope('settings', 'read')
  getSources(@Param('businessId') _businessId: string) {
    return this.bridge.getSources();
  }

  @Get('businesses/:businessId/events')
  @RequireModuleScope('settings', 'read')
  getEvents(
    @Param('businessId') _businessId: string,
    @Query('sourceId') sourceId?: string,
    @Query('origin') origin?: string,
    @Query('level') level?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bridge.getEvents({ sourceId, origin, level, q, limit });
  }

  @Post('businesses/:businessId/ask')
  @RequireModuleScope('settings', 'write')
  askStreams(
    @Param('businessId') _businessId: string,
    @Body() body: AskStreamHubDto,
  ) {
    return this.bridge.askLocalKeyAboutStreams({
      question: typeof body?.question === 'string' ? body.question : '',
      sourceId: typeof body?.sourceId === 'string' ? body.sourceId : undefined,
      level: typeof body?.level === 'string' ? body.level : undefined,
    });
  }
}
