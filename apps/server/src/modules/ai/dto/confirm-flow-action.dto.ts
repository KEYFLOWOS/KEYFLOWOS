import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ConfirmFlowActionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  toolCallId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  toolName?: string;

  @IsOptional()
  @IsObject()
  toolArgs?: Record<string, unknown>;

  @IsBoolean()
  confirmed!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  message?: string;

  /** Server-issued id of the action being confirmed (KF-EXEC-ACTION-001). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmationId?: string;
}
