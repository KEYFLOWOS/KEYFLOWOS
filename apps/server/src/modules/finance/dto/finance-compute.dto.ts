import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ComputeCashflowEntryDto {
  @IsInt()
  @Min(0)
  @Max(120)
  day!: number;

  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  amount_cents!: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  label?: string;
}

export class ComputeEventVendorQuoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  vendor_id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  vendor_name!: string;

  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  quote_cents!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  deposit_bps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  deposit_day?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  balance_day?: number;

  @IsOptional()
  @IsBoolean()
  vat_applicable?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  reliability_score?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  contact_phone?: string;
}

export class ComputeEventComponentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name!: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsInt()
  @Min(0)
  @Max(120)
  duration_days!: number;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ComputeEventVendorQuoteDto)
  quotes!: ComputeEventVendorQuoteDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  depends_on?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  value_score?: number;
}

export class PlanEventCashflowDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  horizon_days?: number;

  @IsInt()
  @Min(-100_000_000_000)
  @Max(100_000_000_000)
  opening_cash_cents!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  safety_reserve_cents?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ComputeCashflowEntryDto)
  scheduled_inflows?: ComputeCashflowEntryDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ComputeCashflowEntryDto)
  scheduled_outflows?: ComputeCashflowEntryDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => ComputeEventComponentDto)
  components!: ComputeEventComponentDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5_000)
  vat_rate_bps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5_000)
  contingency_bps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  explicit_budget_cap_cents?: number | null;
}
