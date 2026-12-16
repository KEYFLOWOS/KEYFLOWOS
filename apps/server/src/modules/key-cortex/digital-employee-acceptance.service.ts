import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

export const MIN_ACCEPTANCE_SAMPLE_SIZE = 10;

export interface AcceptanceScenario {
  name: string;
  days: number;
  routineTasks: string[];
  expectedEscalations: number;
  minSampleSize: number;
}

export interface AcceptanceResult {
  scenario: string;
  status: 'PASSED' | 'FAILED' | 'INSUFFICIENT_DATA';
  score: number | null; // 0-1 when measurable; null when insufficient data
  passed: boolean;
  sampleSize: number;
  routineTasksCovered: string[];
  missingRoutineTasks: string[];
  gaps: string[];
}

/**
 * Digital-employee acceptance evaluator (KF-DIS-SELF-002 hardened).
 *
 * - Fails closed (`passed: false`, `status: 'INSUFFICIENT_DATA'`, `score: null`)
 *   when fewer than `MIN_ACCEPTANCE_SAMPLE_SIZE` verdicts exist.
 * - Verifies actual coverage across all declared `scenario.routineTasks` instead
 *   of passing on a single unrelated auto-approved action.
 * - Does not penalize safe policy escalations within `expectedEscalations`.
 */
@Injectable()
export class DigitalEmployeeAcceptanceService {
  constructor(private readonly prisma: PrismaService) {}

  getScenario(): AcceptanceScenario {
    return {
      name: 'one_week_routine_operations',
      days: 7,
      routineTasks: [
        'process_inbox',
        'send_follow_up_emails',
        'update_crm_status',
        'draft_invoices',
        'schedule_meetings',
        'generate_morning_brief',
      ],
      expectedEscalations: 5,
      minSampleSize: MIN_ACCEPTANCE_SAMPLE_SIZE,
    };
  }

  async evaluate(businessId: string): Promise<AcceptanceResult> {
    const scenario = this.getScenario();

    const verdicts = await this.prisma.client.autonomyVerdict.findMany({
      where: {
        businessId,
        createdAt: { gte: new Date(Date.now() - scenario.days * 24 * 60 * 60 * 1000) },
      },
    });

    const sampleSize = verdicts.length;
    const observedActions = new Set(
      verdicts
        .map((v) => String((v as { action?: unknown; actionType?: unknown }).action ?? (v as { actionType?: unknown }).actionType ?? '').trim().toLowerCase())
        .filter(Boolean),
    );
    const routineTasksCovered = scenario.routineTasks.filter((t) => observedActions.has(t.toLowerCase()));
    const missingRoutineTasks = scenario.routineTasks.filter((t) => !observedActions.has(t.toLowerCase()));

    const gaps: string[] = [];
    if (sampleSize < scenario.minSampleSize) {
      gaps.push(`Insufficient verdicts (${sampleSize}/${scenario.minSampleSize} minimum required for acceptance evaluation)`);
    }
    if (missingRoutineTasks.length > 0) {
      gaps.push(`Missing routine task coverage (${routineTasksCovered.length}/${scenario.routineTasks.length}): ${missingRoutineTasks.join(', ')}`);
    }

    if (sampleSize < scenario.minSampleSize) {
      return {
        scenario: scenario.name,
        status: 'INSUFFICIENT_DATA',
        score: null,
        passed: false,
        sampleSize,
        routineTasksCovered,
        missingRoutineTasks,
        gaps,
      };
    }

    const approved = verdicts.filter((v) => v.allowed && !v.requiresApproval).length;
    const escalations = verdicts.filter((v) => v.requiresApproval || !v.allowed).length;

    const autonomyRate = approved / sampleSize;
    const taskCoverageRate = routineTasksCovered.length / scenario.routineTasks.length;
    // Penalize only excess escalations beyond expectedEscalations, never safe bounded escalations.
    const excessEscalationPenalty =
      escalations > scenario.expectedEscalations
        ? (escalations - scenario.expectedEscalations) / sampleSize
        : 0;
    const score = Math.max(0, Math.min(1, Number(((autonomyRate * 0.5 + taskCoverageRate * 0.5) - excessEscalationPenalty).toFixed(4))));

    if (escalations > scenario.expectedEscalations) {
      gaps.push(`Escalations (${escalations}) exceed threshold (${scenario.expectedEscalations})`);
    }
    if (autonomyRate < 0.6) {
      gaps.push('Autonomous execution rate below 60%');
    }

    const passed = score >= 0.7 && gaps.length === 0;
    return {
      scenario: scenario.name,
      status: passed ? 'PASSED' : 'FAILED',
      score,
      passed,
      sampleSize,
      routineTasksCovered,
      missingRoutineTasks,
      gaps,
    };
  }
}
