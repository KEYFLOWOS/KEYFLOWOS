import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ComputeRosterWorkerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  skills!: string[];

  @IsInt()
  @Min(0)
  @Max(200)
  max_shifts!: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  unavailable_shifts?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  hourly_cost?: number;
}

export class ComputeRosterShiftDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  required_skill!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  required_count?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  slot_group?: string;
}

export class OptimizeRosterDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ComputeRosterWorkerDto)
  workers!: ComputeRosterWorkerDto[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ComputeRosterShiftDto)
  shifts!: ComputeRosterShiftDto[];

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(15)
  max_seconds?: number;
}

export class ComputeVrptwStopDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsInt()
  @Min(0)
  @Max(100_000)
  demand!: number;

  @IsInt()
  @Min(0)
  @Max(100_000)
  window_start!: number;

  @IsInt()
  @Min(0)
  @Max(100_000)
  window_end!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_440)
  service_minutes?: number;
}

export class OptimizeVrptwDto {
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => ComputeVrptwStopDto)
  stops!: ComputeVrptwStopDto[];

  @IsArray()
  @ArrayMaxSize(26)
  travel_matrix!: number[][];

  @IsInt()
  @Min(1)
  @Max(20)
  vehicle_count!: number;

  @IsInt()
  @Min(1)
  @Max(100_000)
  vehicle_capacity!: number;

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(15)
  max_seconds?: number;
}

export class SimulateQueueDto {
  @IsNumber()
  @Min(1)
  @Max(10_080)
  horizon_minutes!: number;

  @IsInt()
  @Min(0)
  @Max(500)
  servers!: number;

  @IsNumber()
  @Min(0)
  @Max(1_000)
  arrival_rate_per_hour!: number;

  @IsNumber()
  @Min(0.1)
  @Max(1_440)
  mean_service_minutes!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10_080)
  max_wait_patience_minutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  seed?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  replications?: number;
}
