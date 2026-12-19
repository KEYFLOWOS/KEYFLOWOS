import { Module } from '@nestjs/common';
import { BusinessGenomeModule } from '../business-genome.module';
import { BlueprintModule } from '../../blueprint/blueprint.module';
import { GenomeDocumentPackController } from './genome-document-pack.controller';
import { GenomeDocumentPackService } from './genome-document-pack.service';

@Module({
  imports: [BusinessGenomeModule, BlueprintModule],
  controllers: [GenomeDocumentPackController],
  providers: [GenomeDocumentPackService],
  exports: [GenomeDocumentPackService],
})
export class GenomeDocumentPackModule {}
