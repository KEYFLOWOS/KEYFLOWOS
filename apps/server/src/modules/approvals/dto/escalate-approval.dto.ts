import { IsOptional, IsString, MaxLength } from 'class-validator';

export class EscalateApprovalDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
