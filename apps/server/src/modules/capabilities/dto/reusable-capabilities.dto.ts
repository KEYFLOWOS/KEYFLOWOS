import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import type {
  AssociationMemberRecord,
  CadenceRule,
  CadenceTargetRecord,
  CommissionTier,
  ContinuingEdRecord,
  DispatchJob,
  DispatchWorker,
  InventoryLotRecord,
  SplitPayerRule,
  StaffCredentialRecord,
  UomConversionRule,
  WorkspaceComplianceMode,
} from '@keyflow/shared';

export class ActivateArchetypePackDto {
  @IsString()
  packId!: string;

  @IsOptional()
  @IsIn(['STANDARD', 'NON_PHI_PRACTICE'])
  complianceMode?: WorkspaceComplianceMode;
}

export class NonPhiCheckDto {
  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @IsIn(['STANDARD', 'NON_PHI_PRACTICE'])
  mode?: WorkspaceComplianceMode;
}

export class AllocateLotsFefoDto {
  @IsString()
  sku!: string;

  @IsNumber()
  @Min(0)
  requestedQty!: number;

  @IsArray()
  lots!: InventoryLotRecord[];

  @IsOptional()
  @IsString()
  asOfIso?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  warningDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  criticalDays?: number;
}

export class ConvertUomDto {
  @IsNumber()
  quantity!: number;

  @IsString()
  fromUnit!: string;

  @IsString()
  toUnit!: string;

  @IsArray()
  rules!: UomConversionRule[];
}

export class EvaluateCadenceDto {
  @IsArray()
  records!: CadenceTargetRecord[];

  @IsArray()
  rules!: CadenceRule[];

  @IsOptional()
  @IsString()
  asOfIso?: string;
}

export class CredentialGateDispatchDto {
  @IsArray()
  workers!: DispatchWorker[];

  @IsArray()
  jobs!: DispatchJob[];

  @IsArray()
  credentials!: StaffCredentialRecord[];

  @IsArray()
  requiredCodes!: string[];

  @IsOptional()
  @IsString()
  asOfIso?: string;
}

export class CalculateCommissionDto {
  @IsNumber()
  @Min(0)
  grossAmountMinor!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deductionMinor?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  flatRateBps?: number;

  @IsOptional()
  @IsArray()
  tiers?: CommissionTier[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  priorPeriodNetMinor?: number;
}

export class SplitPayerDto {
  @IsNumber()
  @Min(0)
  totalMinor!: number;

  @IsObject()
  rule!: SplitPayerRule;
}

export class AssociationStandingDto {
  @IsObject()
  member!: AssociationMemberRecord;

  @IsOptional()
  @IsNumber()
  @Min(0)
  graceDays?: number;

  @IsOptional()
  @IsArray()
  continuingEdRecords?: ContinuingEdRecord[];

  @IsOptional()
  @IsString()
  cycleStartIso?: string;

  @IsOptional()
  @IsString()
  cycleEndIso?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  requiredCredits?: number;

  @IsOptional()
  @IsString()
  asOfIso?: string;

  @IsOptional()
  @IsBoolean()
  includeContinuingEd?: boolean;
}
