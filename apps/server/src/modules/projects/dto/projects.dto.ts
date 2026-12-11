import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateProjectDto {
  @IsString()
  @MaxLength(300)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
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
  @MaxLength(32)
  color?: string;

  @IsOptional()
  @IsNumber()
  hourlyRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  invoiceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  bookingId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  goalId?: string;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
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
  @MaxLength(32)
  color?: string;

  @IsOptional()
  @IsNumber()
  hourlyRate?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  invoiceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  bookingId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  goalId?: string | null;
}

export class CreateProjectTaskDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  priority?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  assigneeId?: string;

  @IsOptional()
  @IsNumber()
  estimatedHours?: number;

  @IsOptional()
  @IsNumber()
  trackedHours?: number;
}

export class UpdateProjectTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  priority?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string | null;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  assigneeId?: string | null;

  @IsOptional()
  @IsNumber()
  estimatedHours?: number | null;

  @IsOptional()
  @IsNumber()
  trackedHours?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsNumber()
  position?: number;
}

export class UpdateProjectTaskStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @IsNumber()
  position?: number;
}

export class ReorderProjectTasksDto {
  @IsArray()
  updates!: { taskId: string; status: string; position: number }[];
}

export class CreateProjectDeliverableDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  kind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;
}

export class UpdateProjectDeliverableDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  kind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string | null;
}

export class CreateProjectMilestoneDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;
}

export class UpdateProjectMilestoneDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  completedAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  invoiceId?: string | null;
}

export class CreateProjectTemplateDto {
  @IsString()
  @MaxLength(300)
  name!: string;

  @IsArray()
  @IsString({ each: true })
  taskTitles!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(128)
  productId?: string;
}

export class CreateProjectFromTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  invoiceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  bookingId?: string;
}

export class UpdateProjectPlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  strategySummary?: string;

  @IsOptional()
  @IsNumber()
  estimatedTotalHours?: number;

  @IsOptional()
  @IsNumber()
  estimatedBudget?: number;

  @IsOptional()
  @IsNumber()
  estimatedPeople?: number;

  @IsOptional()
  @IsNumber()
  estimatedDurationDays?: number;

  @IsOptional()
  @IsObject()
  riskAnalysis?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  swotAnalysis?: Record<string, unknown>;
}

export class CompleteProjectStepEvidenceDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  evidence?: string;
}
