import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { validateMcpEndpointUrl } from '@keyflow/shared';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { McpClientManagerService } from './mcp-client-manager.service';
import { ApproveMcpToolPinDto, ValidateMcpEndpointDto } from './dto/mcp-directory.dto';

@Controller('mcp/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class McpController {
  constructor(
    @Inject(McpClientManagerService) private readonly mcp: McpClientManagerService,
  ) {}

  @Get('directory')
  @RequireModuleScope('operations')
  getDirectory(@Param('businessId') businessId: string) {
    return this.mcp.getDirectoryForBusiness(businessId);
  }

  @Post('validate-endpoint')
  @RequireModuleScope('operations', 'write')
  validateEndpoint(
    @Param('businessId') _businessId: string,
    @Body() body: ValidateMcpEndpointDto,
  ) {
    return validateMcpEndpointUrl(body.url);
  }

  @Post('pins/approve')
  @RequireModuleScope('operations', 'write')
  approveToolPin(
    @Param('businessId') businessId: string,
    @Body() body: ApproveMcpToolPinDto,
  ) {
    return this.mcp.approveToolPin(
      businessId,
      body.serverKey,
      body.toolName,
      body.expectedSha256.toLowerCase(),
    );
  }
}
