import { IsOptional, IsString, MaxLength } from 'class-validator';

export class TakeStaffPerformanceSnapshotDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  assignmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodStart?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodEnd?: string;
}
