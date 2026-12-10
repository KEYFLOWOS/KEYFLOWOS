import { IsOptional, IsString, MaxLength } from 'class-validator';

export class OutboundPhoneCallDto {
  @IsOptional()
  to?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @IsOptional()
  businessId?: unknown;
}
