import { IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SendWhatsAppMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  to!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  message!: string;
}

export class SendWhatsAppDrawerMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  toPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  templateName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  templateLanguage?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  templateParams?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduledAt?: string;
}

export class DraftWhatsAppReplyDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  intentHint?: string;
}

