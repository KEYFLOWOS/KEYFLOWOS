import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module';
import { McpGovernanceController } from './mcp-governance.controller';
import { McpGovernanceService } from './mcp-governance.service';

/**
 * Pure leaf NestJS module for the Inbound Governed MCP Gateway (Wave E).
 * Imports ONLY AuthModule — zero cross-domain circular dependencies.
 */
@Module({
  imports: [AuthModule],
  controllers: [McpGovernanceController],
  providers: [McpGovernanceService],
  exports: [McpGovernanceService],
})
export class McpGovernanceModule {}
