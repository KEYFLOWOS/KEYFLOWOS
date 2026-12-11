import { IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePortalAccessDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  contactId!: string;

  @IsOptional()
  @IsObject()
  settings?: Record<string, boolean>;
}

export class UpdatePortalSettingsDto {
  @IsObject()
  settings!: Record<string, boolean>;
}
