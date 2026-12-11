import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CaptureMarginSnapshotDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
