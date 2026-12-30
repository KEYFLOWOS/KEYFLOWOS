import { Module } from '@nestjs/common';
import { GOOGLE_TOKEN_PORT } from '../../core/ports/platform-ports';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ConnectController } from './connect.controller';
import { GoogleFormsService } from './google-forms.service';
import { GoogleFormsMappingService } from './google-forms-mapping.service';
import { GoogleContactsSyncService } from './google-contacts-sync.service';
import { GoogleBusinessProfileService } from './google-business-profile.service';
import { ConnectorFormMappingService } from './connector-form-mapping.service';
import { OutlookContactsSyncService } from './outlook-contacts-sync.service';
import { ContactSyncService } from './contact-sync.service';
import { SignatureParserService } from './signature-parser.service';
import { MicrosoftOAuthService } from './microsoft-oauth.service';
import { MicrosoftOAuthController } from './microsoft-oauth.controller';
import { GoogleTokenHelper } from './google-token.helper';
import { CrmModule } from '../crm/crm.module';
import { ConnectorModule } from '../../core/connectors/connector.module';

@Module({
  imports: [CrmModule, ConnectorModule],
  controllers: [ConnectController, MicrosoftOAuthController],
  providers: [
    GoogleFormsService,
    GoogleFormsMappingService,
    GoogleContactsSyncService,
    GoogleBusinessProfileService,
    ConnectorFormMappingService,
    OutlookContactsSyncService,
    ContactSyncService,
    SignatureParserService,
    MicrosoftOAuthService,
    {
      provide: GOOGLE_TOKEN_PORT,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => new GoogleTokenHelper(prisma),
    },
  ],
  exports: [
    GoogleFormsService,
    GoogleFormsMappingService,
    GoogleContactsSyncService,
    GoogleBusinessProfileService,
    ConnectorFormMappingService,
    OutlookContactsSyncService,
    ContactSyncService,
    SignatureParserService,
    GOOGLE_TOKEN_PORT,
  ],
})
export class ConnectModule {}
