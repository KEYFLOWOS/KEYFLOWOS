import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { KeyflowCommandController } from './keyflow-command.controller';
import { KeyflowCommandService } from './keyflow-command.service';
import { KeyflowNotesService } from './keyflow-notes.service';
import { KeyflowVoiceService } from './keyflow-voice.service';

@Module({
  imports: [PrismaModule],
  controllers: [KeyflowCommandController],
  providers: [KeyflowCommandService, KeyflowNotesService, KeyflowVoiceService],
  exports: [KeyflowCommandService, KeyflowNotesService, KeyflowVoiceService],
})
export class KeyflowCommandModule {}
