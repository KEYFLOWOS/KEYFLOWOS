import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class VerifyTenantTotpDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit TOTP code' })
  code!: string;
}

export class DisableTenantMfaDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'totpCode must be a 6-digit TOTP code' })
  totpCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  recoveryCode?: string;
}
