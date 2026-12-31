import { Module } from '@nestjs/common';
import { McpClientManagerService } from './mcp-client-manager.service';
import { McpController } from './mcp.controller';

@Module({
  controllers: [McpController],
  providers: [McpClientManagerService],
  exports: [McpClientManagerService],
})
export class McpModule {}
