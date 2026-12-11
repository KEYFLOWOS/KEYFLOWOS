import { IsNumber, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class ForgetContactDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdatePrivacySettingsDto {
  @IsOptional()
  @IsNumber()
  forgetGraceDays?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  defaultForgetReason?: string | null;
}
