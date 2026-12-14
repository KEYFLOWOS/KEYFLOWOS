import { Module } from '@nestjs/common';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { ForgeController } from './forge.controller';
import { ForgeService } from './forge.service';

@Module({
  controllers: [ForgeController],
  providers: [ForgeService, NonPhiBoundaryService],
  exports: [ForgeService],
})
export class ForgeModule {}
