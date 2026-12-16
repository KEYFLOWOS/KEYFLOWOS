import { Global, Module, OnModuleInit } from '@nestjs/common';
import { assertMcpPermitted } from '@keyflow/shared';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { ComputeSidecarClient } from './compute-sidecar.client';
import { DurableOutboxService } from './durable-outbox.service';
import { DeterministicController } from '../../modules/deterministic/deterministic.controller';

@Global()
@Module({
  controllers: [DeterministicController],
  providers: [
    {
      provide: DeterministicRuntimeService,
      useFactory: () => new DeterministicRuntimeService(),
    },
    {
      provide: ComputeSidecarClient,
      useFactory: () => new ComputeSidecarClient(),
    },
    DurableOutboxService,
  ],
  exports: [DeterministicRuntimeService, ComputeSidecarClient, DurableOutboxService],
})
export class DeterministicModule implements OnModuleInit {
  onModuleInit(): void {
    // RULE-D-352: Fail closed at NestJS bootstrap if anyone attempts to enable MCP in production.
    const mcpRequested =
      process.env.MCP_ENABLED === 'true' ||
      process.env.MCP_ENABLED === '1' ||
      process.env.KEY_MCP_ENABLED === 'true' ||
      process.env.KEY_MCP_ENABLED === '1';
    if (mcpRequested) {
      assertMcpPermitted(process.env);
    }
  }
}
