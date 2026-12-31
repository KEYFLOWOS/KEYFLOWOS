import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { OsService } from './os.service';

@Controller('os/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class OsController {
  constructor(
    @Inject(OsService) private readonly osService: OsService,
  ) {}

  @Get('command-center')
  @RequireModuleScope('operations', 'read')
  async commandCenter(@Param('businessId') businessId: string) {
    return this.osService.getCommandCenter(businessId);
  }
}
