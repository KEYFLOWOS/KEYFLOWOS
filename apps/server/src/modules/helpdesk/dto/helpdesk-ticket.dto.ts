import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateHelpdeskTicketDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  priority?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  orgUnitId?: string;
}

export class UpdateHelpdeskTicketDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  priority?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  assignedToId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  orgUnitId?: string | null;
}
