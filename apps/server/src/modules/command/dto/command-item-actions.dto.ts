import { IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class SnoozeCommandItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  until!: string;
}

export class ExecuteCommandItemDto {
  @IsOptional()
  @IsObject()
  result?: Record<string, unknown>;
}

export class AssignCommandItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  ownerType!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  ownerId!: string;
}
