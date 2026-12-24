import { Allow, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateLeadFormDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @Allow()
  fields!: unknown;

  @IsOptional()
  @Allow()
  settings?: unknown;
}

export class UpdateLeadFormDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Allow()
  fields?: unknown;

  @IsOptional()
  @Allow()
  settings?: unknown;
}

export class SubmitLeadFormDto {
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  _hp?: string;

  @IsOptional()
  @IsNumber()
  _t?: number;
}
