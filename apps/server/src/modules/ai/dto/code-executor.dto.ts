import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CodeExecutorToolBridgeDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsObject()
  args?: Record<string, unknown>;
}
