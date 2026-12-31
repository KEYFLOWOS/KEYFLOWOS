import { Module } from '@nestjs/common';
import { ContentRequestService } from './content-request.service';
import { ContentDeliveryService } from './content-delivery.service';
import { ContentInvoiceService } from './content-invoice.service';
import { ContentOpsController } from './content-ops.controller';
import { GoogleDriveModule } from '../google-drive/google-drive.module';

@Module({
  imports: [GoogleDriveModule],
  providers: [ContentRequestService, ContentDeliveryService, ContentInvoiceService],
  controllers: [ContentOpsController],
  exports: [ContentRequestService, ContentDeliveryService, ContentInvoiceService],
})
export class ContentOpsModule {}
