import { Module } from '@nestjs/common';
import { IntegrationHubController } from './integration-hub.controller';
import { IntegrationHubService } from './integration-hub.service';
import { ConnectorHubController } from './connector-hub.controller';
import { ConnectorHubService } from './connector-hub.service';

@Module({
  controllers: [IntegrationHubController, ConnectorHubController],
  providers: [IntegrationHubService, ConnectorHubService],
  exports: [IntegrationHubService, ConnectorHubService],
})
export class IntegrationHubModule {}
