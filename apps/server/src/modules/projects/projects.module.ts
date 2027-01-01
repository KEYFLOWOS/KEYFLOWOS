import { Global, Module } from '@nestjs/common';
import { PROJECTS_PORT } from '../../core/ports/platform-ports';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { ProjectRevenueListener } from './project-revenue.listener';
import { ProjectPlanListener } from './project-plan.listener';
import { ProjectPlannerService } from './project-planner.service';
import { ProjectPlanExecutorService } from './project-plan-executor.service';
import { TimelineModule } from '../timeline/timeline.module';
import { TaskAssignmentModule } from '../task-assignments/task-assignment.module';
import { EvidenceModule } from '../evidence/evidence.module';
import { AiModule } from '../ai/ai.module';
import { BlueprintModule } from '../blueprint/blueprint.module';

@Global()
@Module({
  imports: [TimelineModule, TaskAssignmentModule, EvidenceModule, AiModule, BlueprintModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, { provide: PROJECTS_PORT, useExisting: ProjectsService }, ProjectRevenueListener, ProjectPlanListener, ProjectPlannerService, ProjectPlanExecutorService],
  exports: [ProjectsService, PROJECTS_PORT, ProjectPlannerService, ProjectPlanExecutorService],
})
export class ProjectsModule {}
