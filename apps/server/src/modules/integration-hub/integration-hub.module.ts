import { Module } from '@nestjs/common';
import { IntegrationHubController } from './integration-hub.controller';
import { IntegrationHubService } from './integration-hub.service';
import { ConnectorHubController } from './connector-hub.controller';
import { ConnectorHubService, CONNECTOR_HUB_ENV_TOKEN } from './connector-hub.service';

@Module({
  controllers: [IntegrationHubController, ConnectorHubController],
  providers: [
    IntegrationHubService,
    ConnectorHubService,
    { provide: CONNECTOR_HUB_ENV_TOKEN, useFactory: () => process.env },
  ],
  exports: [IntegrationHubService, ConnectorHubService],
})
export class IntegrationHubModule {}
