import { Transform, Type } from 'class-transformer';
import { IsArray, IsEmail, IsIn, IsObject, IsOptional, IsString, IsUrl, MaxLength, ValidateNested } from 'class-validator';

export const BOOTSTRAP_CURRENCIES = ['TTD', 'USD'] as const;
export type BootstrapCurrency = (typeof BOOTSTRAP_CURRENCIES)[number];

function emptyToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

export function normalizeBootstrapCurrency(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.toUpperCase();
}

/**
 * A single external identity-provider link, shaped like Supabase's
 * `identities` array entries. We only validate the fields we need for
 * Cross-Account Protection (RISC) mapping; extra fields are ignored.
 */
export class UserIdentityDataDto {
  @IsString()
  @IsOptional()
  identity_id?: string;

  @IsString()
  @IsOptional()
  id?: string;

  @IsString()
  @IsOptional()
  provider?: string;

  @IsObject()
  @IsOptional()
  identity_data?: Record<string, unknown>;
}

export class BootstrapDto {
  @IsEmail({}, { message: 'email must be a valid email address' })
  @IsOptional()
  @MaxLength(255)
  @Transform(({ value }) => emptyToUndefined(value))
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  @Transform(({ value }) => emptyToUndefined(value))
  username?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  @Transform(({ value }) => emptyToUndefined(value))
  name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  @Transform(({ value }) => emptyToUndefined(value))
  firstName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  @Transform(({ value }) => emptyToUndefined(value))
  lastName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  @Transform(({ value }) => emptyToUndefined(value))
  phone?: string;

  @IsUrl({}, { message: 'avatarUrl must be a valid URL' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  avatarUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  @Transform(({ value }) => emptyToUndefined(value))
  company?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  @Transform(({ value }) => emptyToUndefined(value))
  referralCode?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeBootstrapCurrency(value))
  @IsString({ message: 'currency must be TTD or USD' })
  @IsIn(BOOTSTRAP_CURRENCIES, { message: 'currency must be TTD or USD' })
  currency?: BootstrapCurrency;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => UserIdentityDataDto)
  identities?: UserIdentityDataDto[];
}
