import { Module, forwardRef } from '@nestjs/common';
import { PhoneVoiceService } from './phone-voice.service';
import { PhoneVoiceController } from './phone-voice.controller';
import { RealtimeBridgeService } from './realtime-bridge.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AiModule } from '../ai/ai.module';
import { KeyAutonomyModule } from '../key-autonomy/key-autonomy.module';
import { ContactAuditService } from '../crm/privacy/contact-audit.service';

@Module({
  imports: [PrismaModule, forwardRef(() => AiModule), forwardRef(() => KeyAutonomyModule)],
  controllers: [PhoneVoiceController],
  providers: [PhoneVoiceService, RealtimeBridgeService, ContactAuditService],
  exports: [PhoneVoiceService, RealtimeBridgeService],
})
export class PhoneVoiceModule {}
