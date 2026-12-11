import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export const DEVICE_MEDIA_TYPES = ['image', 'video', 'audio', 'document'] as const;
export type DeviceMediaType = (typeof DEVICE_MEDIA_TYPES)[number];

export class CreateDeviceCaptureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  objectPath!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  publicUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fileName?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  contentType!: string;

  @IsOptional()
  @IsNumber()
  sizeBytes?: number;

  @IsIn(DEVICE_MEDIA_TYPES)
  mediaType!: DeviceMediaType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  captureMode?: string;

  @IsOptional()
  @IsString()
  extractedText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  linkedEntityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  linkedEntityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;
}

export class CreateContactFromCardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  visualIntakeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string;
}

export class SaveVoicePreferenceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  voiceKey!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  displayName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  provider!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  accent?: string;

  @IsOptional()
  @IsNumber()
  speakingRate?: number;

  @IsOptional()
  @IsNumber()
  pitch?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  personality?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}
