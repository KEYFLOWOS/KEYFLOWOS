import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class RejectProcurementRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class SelectProcurementVendorDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(128)
  supplierConnectionId?: string | null;
}
