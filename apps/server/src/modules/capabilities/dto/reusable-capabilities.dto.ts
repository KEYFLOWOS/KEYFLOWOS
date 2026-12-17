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

/** E1: GET non-phi/events query (owner only). */
export class NonPhiEventsQueryDto {
  @IsOptional()
  @IsIn(['REFUSED', 'MODE_CHANGED', 'BACKSCAN_RUN'])
  kind?: 'REFUSED' | 'MODE_CHANGED' | 'BACKSCAN_RUN';

  @IsOptional()
  @IsString()
  cursor?: string;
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

export class FilterIntakeFieldsDto {
  @IsArray()
  fields!: Array<{ key: string; label?: string }>;

  @IsOptional()
  @IsIn(['STANDARD', 'NON_PHI_PRACTICE'])
  mode?: WorkspaceComplianceMode;
}

export class SaveLotsDto {
  @IsArray()
  inventoryLots!: InventoryLotRecord[];

  @IsOptional()
  @IsArray()
  uomRules?: UomConversionRule[];
}

export class ConsumeLotsFefoDto {
  @IsString()
  sku!: string;

  @IsNumber()
  @Min(1)
  requestedQty!: number;

  @IsOptional()
  @IsString()
  asOfIso?: string;
}

export class SaveCadenceDto {
  @IsArray()
  cadenceRules!: CadenceRule[];

  @IsArray()
  cadenceRecords!: CadenceTargetRecord[];
}

export class SaveCredentialsDto {
  @IsArray()
  staffCredentials!: StaffCredentialRecord[];

  @IsOptional()
  @IsObject()
  commissionDefaults?: { deductionMinor: number; flatRateBps: number };
}

export class SaveBillingRulesDto {
  @IsArray()
  splitPayerRules!: SplitPayerRule[];

  @IsOptional()
  @IsObject()
  commissionDefaults?: { deductionMinor: number; flatRateBps: number };
}

export class SaveAssociationDto {
  @IsArray()
  associationMembers!: AssociationMemberRecord[];

  @IsOptional()
  @IsArray()
  continuingEdRecords?: ContinuingEdRecord[];
}

export class SaveSiteAssetsDto {
  @IsArray()
  siteAssets!: Array<{
    assetId: string;
    label: string;
    model?: string;
    serialNumber: string;
    siteLocation?: string;
    contactId?: string;
    warrantyExpiresAt?: string | null;
    nextCalibrationAt?: string | null;
    nextPmAt?: string | null;
  }>;
}

export class ValidateCustomOrderDto {
  @IsOptional()
  @IsString()
  schemaId?: string;

  @IsOptional()
  @IsObject()
  customSchema?: {
    schemaId: string;
    title: string;
    industryLabel: string;
    complianceMode: WorkspaceComplianceMode;
    fields: Array<{
      key: string;
      label: string;
      type: 'non_empty_string' | 'enum' | 'number_range' | 'positive_integer_cents' | 'boolean_true';
      allowedValues?: string[];
      min?: number;
      max?: number;
    }>;
    requiredApprovals: Array<{ key: string; roleLabel: string }>;
  };

  @IsObject()
  payload!: Record<string, unknown>;
}

export class ExtractDecisionsDto {
  @IsString()
  threadId!: string;

  @IsArray()
  messages!: Array<{
    messageId: string;
    speakerId: string;
    speakerRole?: string;
    timestampIso: string;
    text: string;
  }>;

  @IsOptional()
  @IsNumber()
  @Min(1)
  startingRuleVersion?: number;
}

export class EvaluateContractRiskDto {
  @IsString()
  contractId!: string;

  @IsArray()
  clauses!: Array<{ title: string; body: string }>;
}
