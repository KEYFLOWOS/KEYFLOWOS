import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_DOCUMENT_AMOUNT } from './document-line-item.dto';

/** The frequencies RecurringInvoiceService.calculateNextRunDate knows (schema.prisma, RecurringInvoice.frequency). */
export const RECURRING_FREQUENCIES = ['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUALLY', 'YEARLY', 'CUSTOM'] as const;

/** The statuses a schedule may be set to by PATCH (schema.prisma, RecurringInvoice.status). */
export const RECURRING_STATUSES = ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'] as const;

/** One line of a schedule as a client states it; RecurringInvoiceService validates each line. */
export interface RecurringScheduleLine {
  description: string;
  quantity: number;
  unitPrice: number;
  productId?: string | null;
}

/**
 * RECURRING-SCHEDULE-CONTRACT (FU-L-079): `metadata` of a schedule, what each generated invoice is built from.
 *
 * `items` is checked as an array only. The line rules (description, quantity with at most 2 decimals, a non-negative
 * price, an in-tenant product, whole units on a stock-tracked product; P108, D-166) live in
 * RecurringInvoiceService.validateMetadataItems, which also runs them again on the stored row at every run, and their
 * messages are the pinned P108 contract (test/decimal-quantity.integration.test.ts); a nested DTO would answer the same
 * input with a different message.
 *
 * `taxRate`, `discountType` and `discountValue` are the invoice's (CreateInvoiceDto): type-checked here, their ranges
 * checked by the service with the invoice wording ('Tax rate must be between 0 and 100', 'Discount value must be
 * non-negative', 'Percentage discount cannot exceed 100%', 'Fixed discount cannot exceed the subtotal'), and applied
 * by computeDocumentAmounts in the invoice's order (tax on the subtotal before the discount, D-164).
 *
 * Any other key is stripped by the global ValidationPipe (whitelist).
 */
export class RecurringScheduleMetadataDto {
  @IsOptional()
  @IsArray()
  items?: RecurringScheduleLine[] | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  taxRate?: number | null;

  @IsOptional()
  @IsIn(['PERCENT', 'FIXED'])
  discountType?: 'PERCENT' | 'FIXED' | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  discountValue?: number | null;
}

/**
 * Body of POST /commerce/businesses/:businessId/recurring-invoices (RECURRING-SCHEDULE-CONTRACT, FU-L-079).
 *
 * The route took an inline body type, so the global ValidationPipe saw `Object`: it validated nothing and stripped
 * nothing. The recurring panel's body (`lineItems`, no `amount`, no `startDate`) reached `recurringInvoice.create`
 * with `amount: undefined` and `new Date(undefined)` and answered 500. Each required column is now required here and
 * answers 400 with the field named.
 *
 * Note what is NOT here:
 *   - businessId: it comes from the route param, bound by BusinessGuard.
 *   - the actor: the authenticated user, passed by the controller beside the body.
 *   - status, generatedCount, lastGeneratedAt and the failure fields: the server keeps them.
 *
 * `amount` is what a schedule without `metadata.items` bills (D10), and what the list shows; it is stored rounded to
 * cents (roundMoney). With `metadata.items` the run bills the computed total. The contact's tenant and visibility and
 * the currency (D-13) are checked by the service.
 */
export class CreateRecurringInvoiceDto {
  @IsString()
  @IsNotEmpty()
  contactId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsIn(RECURRING_FREQUENCIES)
  frequency!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_DOCUMENT_AMOUNT)
  amount!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsDateString()
  startDate!: string;

  @IsOptional()
  @IsDateString()
  endDate?: string | null;

  @IsDateString()
  nextRunDate!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RecurringScheduleMetadataDto)
  metadata?: RecurringScheduleMetadataDto | null;
}

/**
 * Body of PATCH /commerce/businesses/:businessId/recurring-invoices/:id (RECURRING-SCHEDULE-CONTRACT, FU-L-079).
 * The create contract with every field optional; `description`, `endDate` and `metadata` may be null (cleared), and
 * `status` is one of RECURRING_STATUSES (a reactivation is held to the plan by the controller). `contactId` is not
 * here: the service never rebinds a schedule's contact on update.
 */
export class UpdateRecurringInvoiceDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsIn(RECURRING_FREQUENCIES)
  frequency?: string;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_DOCUMENT_AMOUNT)
  amount?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string | null;

  @IsOptional()
  @IsDateString()
  nextRunDate?: string;

  @IsOptional()
  @IsIn(RECURRING_STATUSES)
  status?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RecurringScheduleMetadataDto)
  metadata?: RecurringScheduleMetadataDto | null;
}
