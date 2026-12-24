import { Module } from '@nestjs/common';
import { SecurityAuditService } from './security-audit.service';
import { SecurityAuditController } from './security-audit.controller';
import { RuntimeIssueIntelligenceService } from './runtime-issue-intelligence.service';
import { RuntimeIssueIntelligenceController } from './runtime-issue-intelligence.controller';

@Module({
  providers: [SecurityAuditService, RuntimeIssueIntelligenceService],
  controllers: [SecurityAuditController, RuntimeIssueIntelligenceController],
  exports: [SecurityAuditService, RuntimeIssueIntelligenceService],
})
export class SecurityAuditModule {}
