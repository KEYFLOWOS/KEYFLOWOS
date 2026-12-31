import { IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdateInboxConfigDto {
  @IsOptional()
  intakeEnabled?: boolean;

  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  autoApproveThreshold?: number | null;

  @IsOptional()
  createContactsAutomatically?: boolean;
}
