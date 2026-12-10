import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export const PREDICT_EVIDENCE_TASK_TYPES = ['ContactTask', 'ProjectTask'] as const;
export type PredictEvidenceTaskType = (typeof PREDICT_EVIDENCE_TASK_TYPES)[number];

export class PredictEvidenceRequirementDto {
  @IsIn(PREDICT_EVIDENCE_TASK_TYPES)
  taskType!: PredictEvidenceTaskType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title!: string;
}
