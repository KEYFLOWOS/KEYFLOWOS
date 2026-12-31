// @keyflow:dormant — UI surface gated by featureFlags (KEY-9 cleanup target).
import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { BusinessContextService } from '../../core/identity/business-context.service';
import { GoogleDriveModule } from '../google-drive/google-drive.module';

@Module({
  imports: [PrismaModule, GoogleDriveModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, BusinessContextService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
