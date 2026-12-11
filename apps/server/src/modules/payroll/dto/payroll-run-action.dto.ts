import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';

export class MarkPayrollRunPaidDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  paymentAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string;
}

export class DiscardPayrollRunDto {
  @IsOptional()
  @Allow()
  reason?: unknown;
}
