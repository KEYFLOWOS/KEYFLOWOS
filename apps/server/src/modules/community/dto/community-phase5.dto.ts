import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateOpportunityDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @IsString()
  @MaxLength(300)
  title!: string;

  @IsString()
  @MaxLength(10_000)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skillsRequired?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  budgetMin?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budgetMax?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  timeline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsOptional()
  @IsBoolean()
  remoteOk?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachments?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expiresAt?: string;
}

export class UpdateOpportunityDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skillsRequired?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  budgetMin?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budgetMax?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  timeline?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @IsBoolean()
  remoteOk?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expiresAt?: string | null;
}

export class ProposePartnerProgramDto {
  @IsString()
  @MaxLength(128)
  partnerBusinessId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  programType?: string;

  @IsString()
  @MaxLength(240)
  name!: string;

  @IsString()
  @MaxLength(10_000)
  description!: string;

  @IsOptional()
  terms?: unknown;

  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  startDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  endDate?: string;

  @IsOptional()
  @IsIn(['PUBLIC', 'PRIVATE'])
  visibility?: 'PUBLIC' | 'PRIVATE';
}

export class PublishResourceDto {
  @IsString()
  @MaxLength(240)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @IsNumber()
  @Min(0)
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsString()
  @MaxLength(80)
  resourceType!: string;

  @IsString()
  @MaxLength(2048)
  downloadUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  previewUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  licenseTerms?: string;

  @IsOptional()
  @IsBoolean()
  isFree?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fileSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string;
}
