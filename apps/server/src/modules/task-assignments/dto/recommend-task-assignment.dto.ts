import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { TaskType } from '../task-assignment.service';

export class RecommendTaskAssignmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  taskType!: TaskType;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  taskId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  taskTitle?: string;
}
