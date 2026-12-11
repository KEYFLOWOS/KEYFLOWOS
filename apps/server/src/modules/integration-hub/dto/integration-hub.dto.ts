import { IsArray, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ConnectIntegrationProviderDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  authDataRef?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scopes?: string[];

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}

export class RecordIntegrationSyncDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  connectionId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @IsNumber()
  recordsRead?: number;

  @IsOptional()
  @IsNumber()
  recordsCreated?: number;

  @IsOptional()
  @IsNumber()
  recordsUpdated?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  error?: string;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown>;
}
