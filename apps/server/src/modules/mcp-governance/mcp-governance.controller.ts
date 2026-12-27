import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsObject, IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard, isAdminSignIn, type AdminRequestLike } from '../../core/auth/admin.guard';
import { McpGovernanceService, type McpJsonRpcResponse } from './mcp-governance.service';

export class McpJsonRpcRequestDto {
  @IsOptional()
  @IsString()
  jsonrpc?: string;

  @IsOptional()
  id?: string | number | null;

  @IsString()
  method!: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

// Keep @UseGuards strictly below @Controller for public-surface.spec.ts and D-291.
@Controller('api/mcp-governance')
@UseGuards(AuthGuard, AdminGuard)
export class McpGovernanceController {
  constructor(
    @Inject(McpGovernanceService)
    private readonly mcpGovernance: McpGovernanceService,
  ) {}

  private assertSuperAdmin(req: Request): void {
    const r = req as unknown as AdminRequestLike;
    if (!r.user || r.user.role !== 'SUPER_ADMIN' || !isAdminSignIn(r)) {
      throw new ForbiddenException('Super admin access required for MCP Governance Gateway');
    }
  }

  @Get('tools')
  getTools(@Req() req: Request) {
    this.assertSuperAdmin(req);
    return {
      protocolVersion: '2025-03-26',
      manifest: this.mcpGovernance.getManifestSummary(),
      tools: this.mcpGovernance.listTools(),
    };
  }

  @Post('rpc')
  handleRpc(@Req() req: Request, @Body() body: McpJsonRpcRequestDto): McpJsonRpcResponse {
    this.assertSuperAdmin(req);
    return this.mcpGovernance.handleJsonRpc({
      jsonrpc: body.jsonrpc,
      id: body.id ?? null,
      method: body.method,
      params: body.params,
    });
  }
}
