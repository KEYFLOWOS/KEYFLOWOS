import { BadRequestException } from '@nestjs/common';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type { HealthcarePrivacyPolicy } from './healthcare-privacy.types';
import type {
  BriefingAudienceRole,
  CompanySecretaryMinutes,
  MeetingActionItem,
  MeetingDigest,
  MeetingParticipant,
  MeetingResolutionItem,
  MeetingRiskAssessment,
  MeetingSessionRecord,
  StakeholderBriefing,
  StakeholderBriefingsBundle,
  StrategicPathwayOption,
} from './meeting-secretary.types';
import {
  ACTION_RE,
  AUTHORITY_TRIGGER_RE,
  DUE_HINT_RE,
  HIGH_SEVERITY_RISK_RE,
  RESOLUTION_RE,
  RISK_RE,
  audienceForRole,
  classifyRiskCategory,
  deepScrubInlinePhi,
  maskEmailForReadSurface,
  mustScrubMeetingPhi,
  scrubInlinePhiText,
} from './meeting-secretary.domain';

/**
 * Deterministic meeting digest & role-scoped stakeholder briefing builder (DM-06B).
 * Extracted from MeetingSecretaryService (Fowler 2018 Extract Class) with zero DI changes.
 */
export class MeetingDigestBriefingDelegate {
  constructor(private readonly healthcarePrivacy: HealthcarePrivacyService) {}

  buildDeterministicDigest(
    session: MeetingSessionRecord,
    actorId: string,
    nowIso: string,
    privacyPolicy: HealthcarePrivacyPolicy,
  ): MeetingDigest {
    const attendeesDeclared = session.participants.map((p) => p.name);
    const attendeesPresent = Array.from(
      new Set(session.segments.map((s) => s.speakerName)),
    );
    const totalDurationSeconds = session.segments.reduce(
      (max, seg) => Math.max(max, seg.endOffsetSec),
      0,
    );

    const discussionPoints = session.segments.map((seg, i) => ({
      topicIndex: i + 1,
      speakerName: seg.speakerName,
      summary: seg.text,
      sourceSegmentSeqs: [seg.chunkSeq],
    }));

    const resolutions: MeetingResolutionItem[] = [];
    const actionItems: MeetingActionItem[] = [];
    const risks: MeetingRiskAssessment[] = [];

    for (const seg of session.segments) {
      const triggerMap = new Map<string, string>();
      for (const m of seg.text.matchAll(AUTHORITY_TRIGGER_RE)) {
        const key = m[0].toLowerCase();
        if (!triggerMap.has(key)) triggerMap.set(key, m[0]);
      }
      const uniqueTriggers = Array.from(triggerMap.values());
      const hasAuthorityTrigger = uniqueTriggers.length > 0;
      const hasRisk = RISK_RE.test(seg.text);
      const isExternalSafe =
        session.meetingType === 'CLIENT' && !hasAuthorityTrigger && !hasRisk;

      if (RESOLUTION_RE.test(seg.text)) {
        resolutions.push({
          id: `res_${seg.chunkSeq}`,
          epistemicTag: 'OBSERVED_TRANSCRIPT',
          proposedBy: seg.speakerName,
          resolutionText: seg.text,
          requiresAuthorityMatrixReview: hasAuthorityTrigger,
          authorityTriggers: uniqueTriggers,
          externalSafe: isExternalSafe,
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }

      if (ACTION_RE.test(seg.text)) {
        const dueMatch = DUE_HINT_RE.exec(seg.text);
        actionItems.push({
          id: `act_${seg.chunkSeq}`,
          epistemicTag: 'OBSERVED_TRANSCRIPT',
          ownerName: seg.speakerName,
          description: seg.text,
          dueHint: dueMatch ? dueMatch[0] : null,
          priority:
            HIGH_SEVERITY_RISK_RE.test(seg.text) || dueMatch !== null
              ? 'HIGH'
              : 'MEDIUM',
          externalSafe: isExternalSafe,
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }

      if (hasRisk) {
        const category = classifyRiskCategory(seg.text);
        const severity: MeetingRiskAssessment['severity'] =
          HIGH_SEVERITY_RISK_RE.test(seg.text) ? 'HIGH' : 'MEDIUM';
        risks.push({
          id: `rsk_${seg.chunkSeq}`,
          epistemicTag: 'DERIVED_ASSESSMENT',
          category,
          severity,
          summary: seg.text,
          recommendedMitigation:
            category === 'TIMELINE'
              ? 'Escalate vendor/logistics SLA owner immediately and publish contingency ETA to impacted stakeholders.'
              : category === 'COMPLIANCE'
                ? 'Route to Compliance/Governance register with mandatory CAPA owner and freeze affected automation until cleared.'
                : category === 'FINANCIAL'
                  ? 'Run cash-flow sensitivity check and verify spend against Authority Matrix rolling caps before disbursement.'
                  : 'Assign single-threaded operations owner with 48-hour checkpoint review.',
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }
    }

    const allSeqs = session.segments.map((s) => s.chunkSeq);
    const highRiskCount = risks.filter((r) => r.severity === 'HIGH').length;
    const authorityResCount = resolutions.filter(
      (r) => r.requiresAuthorityMatrixReview,
    ).length;

    const strategicPathways: StrategicPathwayOption[] = [
      {
        id: 'path_stabilize',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'CONSERVATIVE_STABILIZE',
        title: 'Stabilize SLA & Governance Gates First',
        rationale:
          highRiskCount > 0
            ? `Addresses ${highRiskCount} high-severity risk(s) and ${authorityResCount} authority-gated resolution(s) before committing new operational load.`
            : 'Locks down formal resolution sign-offs and action-item ownership before expanding scope.',
        tradeoffs:
          'Delays aggressive upside initiatives by 1–2 weeks in exchange for zero SLA/compliance regressions.',
        expectedKpiImpact:
          'Protects on-time delivery SLA, cash runway, and board audit readiness.',
        nextConcreteStep:
          authorityResCount > 0
            ? 'Submit flagged resolutions through Authority Matrix approval quorum before executing disbursements.'
            : 'Confirm owners and target dates on every open action item within 24 hours.',
        supportingSegmentSeqs: allSeqs,
      },
      {
        id: 'path_balanced',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'BALANCED_EXECUTION',
        title: 'Dual-Track Risk Mitigation & Resolution Execution',
        rationale:
          'Runs immediate operational mitigation on detected blockers in parallel with preparing execution checklists for approved resolutions.',
        tradeoffs:
          'Requires tight weekly follow-up across operations and finance owners.',
        expectedKpiImpact:
          'Maintains momentum on approved strategic objectives while capping downside exposure.',
        nextConcreteStep:
          'Distribute role-scoped stakeholder briefings and schedule a 7-day verification checkpoint in Temporal Flow.',
        supportingSegmentSeqs: allSeqs,
      },
    ];

    if (resolutions.length > 0 && highRiskCount === 0) {
      strategicPathways.push({
        id: 'path_accelerate',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'ACCELERATED_GROWTH',
        title: 'Accelerate Approved Initiatives',
        rationale:
          'Zero high-severity blockers detected; approved resolutions can move directly into execution sprint.',
        tradeoffs: 'Higher execution pace requires real-time KPI monitoring.',
        expectedKpiImpact:
          'Faster revenue/capacity realization from approved decisions.',
        nextConcreteStep:
          'Convert approved action items into tracked project milestones immediately.',
        supportingSegmentSeqs: allSeqs,
      });
    }

    const minutes: CompanySecretaryMinutes = {
      epistemicTag: 'OBSERVED_TRANSCRIPT',
      meetingTitle: session.title,
      meetingType: session.meetingType,
      captureSource: session.captureSource,
      googleMeetCode: session.googleMeetCode,
      attendeesDeclared,
      attendeesPresent,
      totalDurationSeconds,
      executiveSummary: `${session.title}: ${session.segments.length} transcript segment(s) recorded (${totalDurationSeconds}s); ${resolutions.length} resolution(s), ${actionItems.length} action item(s), and ${risks.length} risk(s) derived.`,
      discussionPoints,
    };

    const rawDigest: MeetingDigest = {
      digestedAt: nowIso,
      digestedBy: actorId,
      minutes,
      resolutions,
      actionItems,
      risks,
      strategicPathways,
    };

    if (mustScrubMeetingPhi(privacyPolicy)) {
      return this.healthcarePrivacy.scrubPhiForExecutiveSurface(
        deepScrubInlinePhi(rawDigest),
      ) as MeetingDigest;
    }

    return rawDigest;
  }

  buildBriefingsFromState(
    businessId: string,
    session: MeetingSessionRecord,
    privacyPolicy: HealthcarePrivacyPolicy,
    maskRecipientEmails: boolean,
  ): StakeholderBriefingsBundle {
    if (session.status === 'RECORDING' || !session.digest) {
      throw new BadRequestException(
        'Meeting must be freshly digested before generating stakeholder briefings',
      );
    }

    const scrubPhi = mustScrubMeetingPhi(privacyPolicy);
    const isConfidentialMeeting =
      session.meetingType === 'BOARD' ||
      session.meetingType === 'EXECUTIVE' ||
      session.meetingType === 'INVESTOR';

    const groups = new Map<BriefingAudienceRole, MeetingParticipant[]>();
    for (const participant of session.participants) {
      const audience = audienceForRole(participant.role);
      const list = groups.get(audience) ?? [];
      list.push(participant);
      groups.set(audience, list);
    }

    const safeTitle = scrubPhi ? scrubInlinePhiText(session.title) : session.title;
    const briefings: StakeholderBriefing[] = [];

    for (const [audienceRole, recipients] of groups.entries()) {
      const isClient = audienceRole === 'CLIENT_EXTERNAL';
      const isTeam = audienceRole === 'TEAM_MEMBER';
      const isOps = audienceRole === 'OPERATIONS_LEAD';

      let filteredResolutions: MeetingResolutionItem[];
      let filteredActions: MeetingActionItem[];
      let filteredRisks: MeetingRiskAssessment[];
      let filteredPathways: StrategicPathwayOption[];
      let internalMattersRedacted: boolean;
      let executiveSummary: string;

      if (isClient) {
        filteredResolutions = session.digest.resolutions.filter(
          (r) => r.externalSafe,
        );
        filteredActions = session.digest.actionItems.filter(
          (a) => a.externalSafe,
        );
        filteredRisks = [];
        filteredPathways = [];
        internalMattersRedacted = true;
        executiveSummary = `Summary for ${safeTitle}: ${filteredResolutions.length} shared decision(s) and ${filteredActions.length} follow-up item(s).`;
      } else if (isTeam) {
        filteredResolutions = isConfidentialMeeting
          ? []
          : session.digest.resolutions.filter(
              (r) => !r.requiresAuthorityMatrixReview,
            );
        filteredActions = session.digest.actionItems.filter((a) => {
          const triggerHit = AUTHORITY_TRIGGER_RE.test(a.description);
          AUTHORITY_TRIGGER_RE.lastIndex = 0;
          return !triggerHit && !(isConfidentialMeeting && !a.externalSafe);
        });
        filteredRisks = session.digest.risks.filter(
          (r) => r.category !== 'COMPLIANCE' && r.category !== 'FINANCIAL',
        );
        filteredPathways = [];
        internalMattersRedacted = true;
        executiveSummary = `Team briefing for ${safeTitle}: ${filteredResolutions.length} operational decision(s) and ${filteredActions.length} team action item(s).`;
      } else if (isOps) {
        filteredResolutions = session.digest.resolutions.filter(
          (r) => !r.requiresAuthorityMatrixReview,
        );
        filteredActions = session.digest.actionItems;
        filteredRisks = session.digest.risks.filter(
          (r) => r.category !== 'FINANCIAL',
        );
        filteredPathways = session.digest.strategicPathways;
        internalMattersRedacted =
          filteredResolutions.length < session.digest.resolutions.length ||
          filteredRisks.length < session.digest.risks.length;
        executiveSummary = `Operations briefing for ${safeTitle}: ${filteredResolutions.length} operational resolution(s), ${filteredActions.length} action item(s), and ${filteredRisks.length} operational/compliance risk(s).`;
      } else {
        filteredResolutions = session.digest.resolutions;
        filteredActions = session.digest.actionItems;
        filteredRisks = session.digest.risks;
        filteredPathways = session.digest.strategicPathways;
        internalMattersRedacted = false;
        executiveSummary = session.digest.minutes.executiveSummary;
      }

      const formattedRecipients = recipients.map((r) => ({
        name: scrubPhi ? scrubInlinePhiText(r.name) : r.name,
        email:
          scrubPhi && maskRecipientEmails
            ? maskEmailForReadSurface(r.email)
            : r.email,
        role: r.role,
      }));

      let briefing: StakeholderBriefing = {
        audienceRole,
        recipients: formattedRecipients,
        phiScrubbed: scrubPhi,
        internalMattersRedacted,
        executiveSummary,
        resolutions: filteredResolutions,
        actionItems: filteredActions,
        risks: filteredRisks,
        strategicPathways: filteredPathways,
      };

      if (scrubPhi) {
        const scrubbedPayload = this.healthcarePrivacy.scrubPhiForExecutiveSurface(
          deepScrubInlinePhi({
            executiveSummary: briefing.executiveSummary,
            resolutions: briefing.resolutions,
            actionItems: briefing.actionItems,
            risks: briefing.risks,
            strategicPathways: briefing.strategicPathways,
          }),
        ) as Pick<
          StakeholderBriefing,
          | 'executiveSummary'
          | 'resolutions'
          | 'actionItems'
          | 'risks'
          | 'strategicPathways'
        >;
        briefing = {
          ...briefing,
          ...scrubbedPayload,
          recipients: formattedRecipients,
          phiScrubbed: true,
        };
      }

      briefings.push(briefing);
    }

    return {
      meetingId: session.id,
      businessId,
      meetingTitle: safeTitle,
      privacyTier: privacyPolicy.privacyTier,
      generatedAt: new Date().toISOString(),
      briefings,
    };
  }
}
