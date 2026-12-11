import { IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class InviteBusinessMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role!: string;

  @IsOptional()
  @IsObject()
  scopes?: Record<string, string>;

  @IsOptional()
  @IsNumber()
  maxApprovalTier?: number;
}

export class UpdateBusinessMemberRoleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  role!: string;
}

export class UpdateBusinessMemberScopesDto {
  @IsObject()
  scopes!: Record<string, string>;

  @IsNumber()
  maxApprovalTier!: number;
}
