import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

export class InboundEmailAttachmentDto {
  @IsString()
  @MaxLength(256)
  filename!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  mimeType?: string;

  @IsOptional()
  @IsString()
  contentBase64?: string;
}

export class InboundEmailWebhookDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(640)
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  subject?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  externalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  messageId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  senderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  receivedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  authenticationResults?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  dkim?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  spf?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  dmarc?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => InboundEmailAttachmentDto)
  attachments?: InboundEmailAttachmentDto[];
}

export class InboundSmsWebhookDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  to?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  externalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  senderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  receivedAt?: string;
}
