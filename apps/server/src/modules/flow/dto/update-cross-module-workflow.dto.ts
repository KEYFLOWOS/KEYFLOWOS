import { Allow, IsBoolean, IsOptional } from 'class-validator';

export class UpdateCrossModuleWorkflowDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @Allow()
  config?: unknown;
}
