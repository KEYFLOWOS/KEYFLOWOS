import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SimulateCashflowRunwayDto {
  @IsNumber()
  startingCash!: number;

  @IsNumber()
  @Min(0)
  monthlyRevenueMean!: number;

  @IsNumber()
  @Min(0)
  @Max(2)
  monthlyRevenueVolatility!: number;

  @IsNumber()
  @Min(0)
  monthlyExpenseMean!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  monthlyExpenseVolatility?: number;

  @IsInt()
  @Min(1)
  @Max(60)
  horizonMonths!: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(25000)
  iterations?: number;

  @IsOptional()
  @IsInt()
  seed?: number;
}

export class ForecastDemandEoqDto {
  @IsArray()
  @ArrayMinSize(4)
  @IsNumber({}, { each: true })
  series!: number[];

  @IsInt()
  @Min(2)
  @Max(52)
  seasonLength!: number;

  @IsInt()
  @Min(1)
  @Max(24)
  horizon!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  orderingCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  holdingCostPerUnitPerYear?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  leadTimeDays?: number;
}

export class RfmCustomerItemDto {
  @IsString()
  customerId!: string;

  @IsNumber()
  @Min(0)
  recencyDays!: number;

  @IsNumber()
  @Min(0)
  frequencyCount!: number;

  @IsNumber()
  @Min(0)
  monetaryTotal!: number;
}

export class SegmentCustomersRfmDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RfmCustomerItemDto)
  customers!: RfmCustomerItemDto[];
}

export class ParseFinancialDocumentDto {
  @IsIn(['receipt', 'bank_slip'])
  documentType!: 'receipt' | 'bank_slip';

  @IsString()
  rawText!: string;
}

export class GeoPointDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

export class ServiceZoneDto {
  @IsString()
  id!: string;

  @IsString()
  name!: string;

  @IsInt()
  @Min(0)
  baseFeeCents!: number;

  @IsInt()
  @Min(0)
  perKmCents!: number;

  @IsArray()
  @ArrayMinSize(3)
  @ValidateNested({ each: true })
  @Type(() => GeoPointDto)
  vertices!: GeoPointDto[];
}

export class DeliveryQuoteDto {
  @ValidateNested()
  @Type(() => GeoPointDto)
  origin!: GeoPointDto;

  @ValidateNested()
  @Type(() => GeoPointDto)
  destination!: GeoPointDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ServiceZoneDto)
  zones!: ServiceZoneDto[];

  @IsOptional()
  @IsNumber()
  @Min(5)
  @Max(120)
  averageSpeedKmh?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  prepMinutes?: number;
}

export class EvaluatePolicyDto {
  @IsIn(['discount_refund', 'llm_escalation'])
  pack!: 'discount_refund' | 'llm_escalation';

  @IsObject()
  facts!: Record<string, unknown>;
}

export class ValidateTransitionDto {
  @IsIn(['invoice', 'booking', 'approval'])
  machine!: 'invoice' | 'booking' | 'approval';

  @IsString()
  from!: string;

  @IsString()
  event!: string;

  @IsObject()
  context!: Record<string, unknown>;
}

export class EvaluateMechanismDto {
  @IsString()
  operationId!: string;
}

