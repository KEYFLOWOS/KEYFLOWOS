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
  fields!: any;

  @IsOptional()
  @Allow()
  settings?: any;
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
  fields?: any;

  @IsOptional()
  @Allow()
  settings?: any;
}

export class SubmitLeadFormDto {
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;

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
