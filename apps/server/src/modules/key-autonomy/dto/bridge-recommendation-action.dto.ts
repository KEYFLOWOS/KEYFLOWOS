import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import type { GenomeRecommendationActionKind } from '../../business-genome/key-genome/key-genome.types';

export class BridgeRecommendationActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actionKind?: GenomeRecommendationActionKind;

  @IsOptional()
  @IsBoolean()
  confirmBridge?: boolean;
}
