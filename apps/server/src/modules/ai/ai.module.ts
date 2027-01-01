import { Global, Module, forwardRef } from '@nestjs/common';
import { AI_USAGE_PORT } from '../../core/ports/ai-usage.port';
import { DOCUMENT_INTELLIGENCE_PORT } from '../../core/ports/document-intelligence.port';
import {
  AI_OVERSIGHT_PORT,
  AI_MESSAGE_SENDER_PORT,
  CONNECTOR_INTELLIGENCE_PORT,
  DEFAULT_TRIGGERS_PORT,
  FLOW_ORCHESTRATOR_PORT,
  KEY_TOOL_SIGHT_PORT,
  registerKeyToolSightPort,
} from '../../core/ports/ai-governance-and-messaging.port';
import { FLOW_TOOL_CATALOG_PORT } from '../../core/ports/flow-tool-catalog.port';
import { FLOW_TOOLS, getToolByName } from './flow-tool-registry';
import { resolveKeyToolSight } from './key-tool-sight';
import {
  memberlessHandoffOffered,
  readBusinessContactRoute,
  withoutFollowUpPromises,
} from './memberless-handoff';
import { AiController } from './ai.controller';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';
import { AiUsageAdminController } from './ai-usage-admin.controller';
import { AiUsageAlertSchedulerService } from './ai-usage-alert-scheduler.service';
import { AgentController } from './agent.controller';
import { AiListener } from './ai.listener';
import { AiAdvisorService } from './ai-advisor.service';
import { AiUsageService } from './ai-usage.service';
import { OutputTemplateService } from './output-template.service';
import { OutputTemplateController } from './output-template.controller';
import { FlowOrchestratorService } from './flow-orchestrator.service';
import { AiFlowController } from './flow.controller';
import { GraphActionsController } from './graph-actions.controller';
import { BusinessGraphService } from './business-graph.service';
import { AiOversightService } from './ai-oversight.service';
import { ApprovalRoutingService } from './approval-routing.service';
import { AiExecutionLogService } from './ai-execution-log.service';
import { CapabilityModelService } from './capability-map/capability-map.service';
import { IntentParserService } from './intent-parser.service';
import { PlannerService } from './planner.service';
import { AiMemoryService } from './ai-memory.service';
import { StrategicIntelligenceService } from './strategic-intelligence.service';
import { ProAutoMonitorService } from './pro-auto-monitor.service';
import { ProfileIntelligenceService } from './profile-intelligence.service';
import { BlueprintOnboardingService } from './blueprint-onboarding.service';
import { BlueprintOnboardingController } from './blueprint-onboarding.controller';
import { WorkspaceRecommendationsService } from './workspace-recommendations.service';
import { ModelGatewayService } from './model-gateway.service';
import { LocalMeshProviderService } from './local-mesh-provider.service';
import { FederatedInferenceAdapter } from './federated-inference.adapter';
import { MODEL_LIFECYCLE_CATALOG, MODEL_LIFECYCLE_CATALOG_TOKEN } from './model-lifecycle-catalog';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';
import { BusinessMatchingService } from './business-matching.service';
import { MatchRefreshSchedulerService } from './match-refresh-scheduler.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { RedisModule } from '../../core/redis/redis.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { BlueprintModule } from '../blueprint/blueprint.module';
import { TimelineModule } from '../timeline/timeline.module';
import { FinanceModule } from '../finance/finance.module';
import { CommandModule } from '../command/command.module';
import { GoogleDriveModule } from '../google-drive/google-drive.module';
import { TaskAssignmentModule } from '../task-assignments/task-assignment.module';
import { KeyAutonomyModule } from '../key-autonomy/key-autonomy.module';
import { KeyCortexModule } from '../key-cortex/key-cortex.module';
import { KeyGenomeModule } from '../business-genome/key-genome/key-genome.module';
import { ConversationGenomeExtractorService } from './conversation-genome-extractor.service';
import { CodeExecutorService } from './code-executor.service';
import { CodeExecutorController } from './code-executor.controller';
import { ExpensesModule } from '../expenses/expenses.module';
import { ContractsModule } from '../contracts/contracts.module';
import { HelpdeskModule } from '../helpdesk/helpdesk.module';
import { KeyInboxModule } from '../key-inbox/key-inbox.module';
import { McpModule } from '../mcp/mcp.module';
import { StructureModule } from '../structure/structure.module';
import { PayrollModule } from '../payroll/payroll.module';
import { StaffPerformanceModule } from '../staff-performance/staff-performance.module';
import { CommerceModule } from '../commerce/commerce.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { KeyCommandService } from './key-command.service';
import { AutopilotRulesService } from './autopilot-rules.service';
import { PlanExecutorService } from './plan-executor.service';
import { FeedbackLoopService } from './feedback-loop.service';
import { ActionDispatcherService } from './action-dispatcher.service';
import { ProactiveSuggestionService } from './proactive-suggestion.service';
import { WorkflowTemplateService } from './workflow-template.service';
import { AgentTriggerService } from './agent-trigger.service';
import { AgentHealthService } from './agent-health.service';
import { AgentBusService } from './agent-bus.service';
import { AgentStateMachineService } from './agent-state-machine.service';
import { PatternDetectorService } from './pattern-detector.service';
import { DefaultTriggersService } from './default-triggers.service';
import { DocumentIntelligenceService } from './document-intelligence.service';
import { ConnectorIntelligenceService } from './connector-intelligence.service';
import { ConversationalAIService } from './conversational-ai.service';
import { CalendarIntelligenceService } from './calendar-intelligence.service';
import { UndoService } from './undo.service';
import { QueueService } from './queue.service';
import { CronSchedulerService } from './cron-scheduler.service';
import { AiMessageSenderService } from './ai-message-sender.service';
import { SemanticMemoryService } from './semantic-memory.service';
import { RoleEngineService } from './role-engine.service';
import { UnifiedInboxService } from './unified-inbox.service';
import { JourneyOrchestratorService } from './journey-orchestrator.service';
import { MorningBriefingService } from './morning-briefing.service';
import { EveningSweepService } from './evening-sweep.service';
import { GoalTrackerService } from './goal-tracker.service';
import { WorkloadAggregatorService } from './workload-aggregator.service';
import { TaskPrioritizerService } from './task-prioritizer.service';
import { CapacityInsightService } from './capacity-insight.service';
import { TaskRebalancerService } from './task-rebalancer.service';
import { ChaserService } from './chaser.service';
import { CrossBusinessIntelligenceService } from './cross-business-intelligence.service';
import { AiIntelligenceController } from './ai-intelligence.controller';
import { KeyAgentConfigService } from './key-agent-config.service';
import { AiApprovalsController } from './ai-approvals.controller';
import { AiApprovalsService } from './ai-approvals.service';

@Global()
@Module({
  imports: [PrismaModule, RedisModule, SubscriptionsModule, forwardRef(() => BlueprintModule), TimelineModule, FinanceModule, CommandModule, GoogleDriveModule, TaskAssignmentModule, forwardRef(() => KeyAutonomyModule), forwardRef(() => KeyCortexModule), ExpensesModule, ContractsModule, HelpdeskModule, KeyInboxModule, forwardRef(() => CommerceModule), forwardRef(() => WhatsAppModule), McpModule, StructureModule, PayrollModule, StaffPerformanceModule, KeyGenomeModule],
  controllers: [AiController, AiSettingsController, OutputTemplateController, AiFlowController, GraphActionsController, AiUsageAdminController, AiIntelligenceController, BlueprintOnboardingController, AiApprovalsController, AgentController, CodeExecutorController],
  providers: [
    AiListener,
    ModelGatewayService,
    LocalMeshProviderService,
    FederatedInferenceAdapter,
    LLMCostService,
    LangfuseService,
    AiAdvisorService,
    AiUsageService,
    { provide: AI_USAGE_PORT, useExisting: AiUsageService },
    AiUsageAlertSchedulerService,
    OutputTemplateService,
    FlowOrchestratorService,
    { provide: FLOW_ORCHESTRATOR_PORT, useExisting: FlowOrchestratorService },
    ConversationGenomeExtractorService,
    CodeExecutorService,
    BusinessGraphService,
    AiOversightService,
    { provide: AI_OVERSIGHT_PORT, useExisting: AiOversightService },
    ApprovalRoutingService,
    AiApprovalsService,
    AiExecutionLogService,
    CapabilityModelService,
    IntentParserService,
    PlannerService,
    AiMemoryService,
    StrategicIntelligenceService,
    ProAutoMonitorService,
    ProfileIntelligenceService,
    BlueprintOnboardingService,
    WorkspaceRecommendationsService,
    BusinessMatchingService,
    MatchRefreshSchedulerService,
    KeyCommandService,
    AutopilotRulesService,
    PlanExecutorService,
    WorkloadAggregatorService,
    FeedbackLoopService,
    ActionDispatcherService,
    ProactiveSuggestionService,
    WorkflowTemplateService,
    AgentTriggerService,
    AgentHealthService,
    AgentBusService,
    AgentStateMachineService,
    PatternDetectorService,
    DefaultTriggersService,
    { provide: DEFAULT_TRIGGERS_PORT, useExisting: DefaultTriggersService },
    DocumentIntelligenceService,
    { provide: DOCUMENT_INTELLIGENCE_PORT, useExisting: DocumentIntelligenceService },
    ConnectorIntelligenceService,
    { provide: CONNECTOR_INTELLIGENCE_PORT, useExisting: ConnectorIntelligenceService },
    ConversationalAIService,
    CalendarIntelligenceService,
    UndoService,
    QueueService,
    CronSchedulerService,
    AiMessageSenderService,
    { provide: AI_MESSAGE_SENDER_PORT, useExisting: AiMessageSenderService },
    SemanticMemoryService,
    RoleEngineService,
    UnifiedInboxService,
    JourneyOrchestratorService,
    MorningBriefingService,
    EveningSweepService,
    GoalTrackerService,
    WorkloadAggregatorService,
    TaskPrioritizerService,
    CapacityInsightService,
    TaskRebalancerService,
    AiSettingsService,
    ChaserService,
    CrossBusinessIntelligenceService,
    KeyAgentConfigService,
    { provide: MODEL_LIFECYCLE_CATALOG_TOKEN, useValue: MODEL_LIFECYCLE_CATALOG },
    {
      provide: FLOW_TOOL_CATALOG_PORT,
      useValue: { tools: FLOW_TOOLS, getToolByName },
    },
    {
      provide: KEY_TOOL_SIGHT_PORT,
      useFactory: () => {
        const port = {
          resolveKeyToolSight,
          memberlessHandoffOffered,
          readBusinessContactRoute,
          withoutFollowUpPromises,
        };
        registerKeyToolSightPort(port);
        return port;
      },
    },
  ],
  exports: [
    ModelGatewayService,
    LocalMeshProviderService,
    FederatedInferenceAdapter,
    LLMCostService,
    AiAdvisorService,
    AiUsageService,
    AI_USAGE_PORT,
    AiUsageAlertSchedulerService,
    OutputTemplateService,
    FlowOrchestratorService,
    FLOW_ORCHESTRATOR_PORT,
    BusinessGraphService,
    AiOversightService,
    AI_OVERSIGHT_PORT,
    ApprovalRoutingService,
    AiExecutionLogService,
    CapabilityModelService,
    IntentParserService,
    PlannerService,
    AiMemoryService,
    StrategicIntelligenceService,
    ProAutoMonitorService,
    ProfileIntelligenceService,
    WorkspaceRecommendationsService,
    BusinessMatchingService,
    KeyCommandService,
    AutopilotRulesService,
    PlanExecutorService,
    FeedbackLoopService,
    ActionDispatcherService,
    ProactiveSuggestionService,
    WorkflowTemplateService,
    AgentTriggerService,
    AgentHealthService,
    AgentBusService,
    AgentStateMachineService,
    PatternDetectorService,
    DefaultTriggersService,
    DEFAULT_TRIGGERS_PORT,
    DocumentIntelligenceService,
    DOCUMENT_INTELLIGENCE_PORT,
    ConnectorIntelligenceService,
    CONNECTOR_INTELLIGENCE_PORT,
    ConversationalAIService,
    CalendarIntelligenceService,
    UndoService,
    QueueService,
    CronSchedulerService,
    AiMessageSenderService,
    AI_MESSAGE_SENDER_PORT,
    SemanticMemoryService,
    RoleEngineService,
    UnifiedInboxService,
    JourneyOrchestratorService,
    MorningBriefingService,
    EveningSweepService,
    GoalTrackerService,
    WorkloadAggregatorService,
    TaskPrioritizerService,
    CapacityInsightService,
    TaskRebalancerService,
    ChaserService,
    KeyAgentConfigService,
    FLOW_TOOL_CATALOG_PORT,
    KEY_TOOL_SIGHT_PORT,
    LocalMeshProviderService,
  ],
})
export class AiModule {}
