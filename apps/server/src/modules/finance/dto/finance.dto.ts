import {
  Allow,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { CreateExchangeRateInput } from '../exchange-rate.service';

export const ACCOUNTING_BASES = ['CASH', 'ACCRUAL'] as const;

export class CreateJournalEntryDto {
  @IsString()
  @MaxLength(64)
  date!: string;

  @IsString()
  @MaxLength(500)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;

  @IsArray()
  entries!: Array<{ accountId: string; debit?: number; credit?: number; memo?: string }>;
}

export class ResolveFinanceDiscrepancyDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resolution?: string | null;
}

export class CategorizeBankTransactionsDto {
  @IsArray()
  @IsString({ each: true })
  bankTransactionIds!: string[];
}

export class FinanceDateRangeDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  since?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  until?: string;
}

export class MatchBankTransactionDto {
  @IsString()
  @MaxLength(128)
  transactionId!: string;
}

export class CreateBankReconciliationDto {
  @IsString()
  @MaxLength(128)
  accountId!: string;

  @IsString()
  @MaxLength(64)
  periodStart!: string;

  @IsString()
  @MaxLength(64)
  periodEnd!: string;

  @Allow()
  statementBalance!: number | string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class TaxFilingDueDateDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class TaxFilingPaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class ExportAccountantPackDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodStart?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodEnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  start?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  end?: string;

  @IsOptional()
  @IsIn(ACCOUNTING_BASES)
  basis?: (typeof ACCOUNTING_BASES)[number];

  @IsOptional()
  @IsNumber()
  expiresIn?: number;
}

export class EmailAccountantPackDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodStart?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodEnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  start?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  end?: string;

  @IsOptional()
  @IsIn(ACCOUNTING_BASES)
  basis?: (typeof ACCOUNTING_BASES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(320)
  to?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string | null;

  @IsOptional()
  @IsBoolean()
  saveRecipient?: boolean;
}

export class CreateCashReserveDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsString()
  @MaxLength(500)
  purpose!: string;

  @IsOptional()
  @IsNumber()
  targetAmount?: number;

  @IsOptional()
  @IsNumber()
  currentAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;
}

export class UpdateCashReserveDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @IsOptional()
  @IsNumber()
  targetAmount?: number;

  @IsOptional()
  @IsNumber()
  currentAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;
}

export class SyncBankFeedCursorDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;
}

export class BulkCreateExchangeRatesDto {
  @IsArray()
  rates!: CreateExchangeRateInput[];
}

export class RunDepreciationAsOfDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  asOf?: string;
}

export class DisposeFixedAssetDto {
  @IsNumber()
  proceeds!: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  disposalDate?: string;
}
