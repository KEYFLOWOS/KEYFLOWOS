import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ExecuteGoalPlanOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  traceId?: string;

  @IsOptional()
  @IsBoolean()
  skipApproval?: boolean;
}
