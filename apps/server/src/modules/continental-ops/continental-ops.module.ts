import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { DeliveryNoteService } from './delivery-note.service';
import { DeliveryNoteController } from './delivery-note.controller';
import { PaymentReceiptService } from './payment-receipt.service';
import { ReceiptController } from './receipt.controller';
import { GoodsReceiptService } from './goods-receipt.service';
import { GoodsReceiptController } from './goods-receipt.controller';
import { StockCountService } from './stock-count.service';
import { StockCountController } from './stock-count.controller';
import { SerialWarrantyService } from './serial-warranty.service';
import { SerialWarrantyController } from './serial-warranty.controller';
import { DispatchQrService } from './dispatch-qr.service';
import { DispatchQrController } from './dispatch-qr.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    DeliveryNoteController,
    ReceiptController,
    GoodsReceiptController,
    StockCountController,
    SerialWarrantyController,
    DispatchQrController,
  ],
  providers: [
    DeliveryNoteService,
    PaymentReceiptService,
    GoodsReceiptService,
    StockCountService,
    SerialWarrantyService,
    DispatchQrService,
  ],
  exports: [
    DeliveryNoteService,
    PaymentReceiptService,
    GoodsReceiptService,
    StockCountService,
    SerialWarrantyService,
    DispatchQrService,
  ],
})
export class ContinentalOpsModule {}
