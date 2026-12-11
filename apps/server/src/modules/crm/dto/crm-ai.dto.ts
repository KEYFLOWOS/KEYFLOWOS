import { IsArray, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export interface CrmAiTaskInput {
  contactId: string;
  contactName?: string;
  title: string;
  dueDate: string;
  priority: 'HIGH' | 'NORMAL' | 'LOW';
}

export class CrmAiCommandDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  command!: string;
}

export class CrmAiPromptDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  prompt!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  contactIds?: string[];
}

export class CrmAiExecuteTasksDto {
  @IsArray()
  tasks!: CrmAiTaskInput[];
}

export class CrmAiGuidelinesDto {
  @IsArray()
  @IsString({ each: true })
  guidelines!: string[];
}

export class CrmAiNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  noteBody!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  noteId?: string;
}

export class CrmAiQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  query!: string;
}

export class CrmAiActionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  action!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}
