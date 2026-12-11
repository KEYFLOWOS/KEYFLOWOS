import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RunKeyCortexEvalDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  suite?: string;
}
