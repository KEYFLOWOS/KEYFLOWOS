import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { CrmModule } from '../crm/crm.module';
import { CommerceModule } from '../commerce/commerce.module';
import { TrashController } from './trash.controller';

@Module({
  imports: [PrismaModule, CrmModule, CommerceModule],
  controllers: [TrashController],
})
export class TrashModule {}
