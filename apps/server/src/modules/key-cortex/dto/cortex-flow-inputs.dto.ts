import { Allow, IsOptional } from 'class-validator';

export class CortexFlowInputsDto {
  @IsOptional()
  @Allow()
  inputs?: unknown;
}
