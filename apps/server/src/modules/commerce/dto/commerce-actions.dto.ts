import {
  Allow,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { CreateProductDto } from './create-product.dto';

export const COMMERCE_TEMPLATES = ['classic', 'modern', 'minimal'] as const;
export const BULK_INVOICE_ACTIONS = ['send', 'void', 'delete'] as const;
export const BULK_QUOTE_ACTIONS = ['send', 'reject', 'delete'] as const;
export const INVOICE_SEND_CHANNELS = ['email', 'whatsapp', 'manual'] as const;
export const PAYMENT_EVIDENCE_SOURCES = ['drive', 'upload'] as const;

export class ProductCostProfileDto {
  @IsOptional()
  @IsNumber()
  sourceCost?: number;

  @IsOptional()
  @IsNumber()
  shippingEstimate?: number;

  @IsOptional()
  @IsNumber()
  dutiesEstimate?: number;

  @IsOptional()
  @IsNumber()
  packagingCost?: number;

  @IsOptional()
  @IsNumber()
  transactionCost?: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;
}

export class OptionalCurrencyDto {
  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;
}

export class BulkCreateProductsDto {
  @IsArray()
  products!: CreateProductDto[];
}

export class OptionalReasonDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class CommerceDocumentTemplatesDto {
  @IsOptional()
  @IsIn(COMMERCE_TEMPLATES)
  invoiceTemplate?: (typeof COMMERCE_TEMPLATES)[number];

  @IsOptional()
  @IsIn(COMMERCE_TEMPLATES)
  quoteTemplate?: (typeof COMMERCE_TEMPLATES)[number];
}

export class BulkInvoiceActionDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsIn(BULK_INVOICE_ACTIONS)
  action!: (typeof BULK_INVOICE_ACTIONS)[number];
}

export class BulkQuoteActionDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsIn(BULK_QUOTE_ACTIONS)
  action!: (typeof BULK_QUOTE_ACTIONS)[number];
}

export class PublicQuoteAcceptDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  visitorId?: string;

  @IsOptional()
  @Allow()
  termsVersion?: unknown;
}

export class PublicQuoteRejectDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  visitorId?: string;
}

export class SendGmailMessageDto {
  @IsString()
  @MaxLength(320)
  to!: string;

  @IsString()
  @MaxLength(500)
  subject!: string;

  @IsString()
  htmlBody!: string;
}

export class ReplyGmailMessageDto {
  @IsString()
  @MaxLength(500)
  inReplyTo!: string;

  @IsString()
  @MaxLength(320)
  to!: string;

  @IsString()
  @MaxLength(500)
  subject!: string;

  @IsString()
  htmlBody!: string;
}

export class SendCommerceEmailRequiredDto {
  @IsString()
  @MaxLength(320)
  recipientEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string;
}

export class SendCommerceEmailOptionalDto {
  @IsOptional()
  @IsString()
  @MaxLength(320)
  recipientEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string;
}

export class SendInvoiceChannelDto {
  @IsOptional()
  @IsString()
  @MaxLength(320)
  recipientEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string;

  @IsOptional()
  @IsIn(INVOICE_SEND_CHANNELS)
  channel?: (typeof INVOICE_SEND_CHANNELS)[number];
}

export class OptionalRecipientEmailDto {
  @IsOptional()
  @IsString()
  @MaxLength(320)
  recipientEmail?: string;
}

export class AttachPaymentEvidenceDto {
  @IsString()
  @MaxLength(2000)
  evidenceUrl!: string;

  @IsString()
  @MaxLength(128)
  evidenceMimeType!: string;

  @IsString()
  @MaxLength(500)
  filename!: string;

  @IsIn(PAYMENT_EVIDENCE_SOURCES)
  source!: (typeof PAYMENT_EVIDENCE_SOURCES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(256)
  driveFileId?: string;
}

export class SubmitManualPaymentProofDto {
  @IsOptional()
  @Allow()
  amount?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class CreateInvoicePayLinkDto {
  @IsOptional()
  @IsNumber()
  expiresInDays?: number;
}

export class PublicInvoiceCheckoutDto {
  @IsString()
  @MaxLength(64)
  method!: string;

  @IsOptional()
  @Allow()
  amount?: unknown;
}
