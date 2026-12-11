import { Allow, IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class CreateKeyflowNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  targetType!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  targetId!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(200)
  targetLabel?: string | null;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

export class UpdateKeyflowNoteDto {
  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(200)
  targetLabel?: string | null;
}

export class SynthesizeKeyflowVoiceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  text!: string;

  @IsOptional()
  @Allow()
  voice?: any;

  @IsOptional()
  @Allow()
  format?: any;
}
