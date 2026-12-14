import { describe, it, expect } from 'vitest';
import { BookingOptimizerService } from '../../modules/bookings/booking-optimizer.service';
import { BusinessGraphService, type BusinessGraphSnapshot } from '../../modules/ai/business-graph.service';

describe('LC-D56 Wave 2D: Phase 4 Zero-AI Deterministic Engines wired into live production services', () => {
  it('BookingOptimizerService wires solveDispatchSchedule & computeDeterministicHealthScore with zero LLM calls', () => {
    const optimizer = new BookingOptimizerService({} as never, {} as never);

    const schedule = optimizer.optimizeDispatchAssignments(
      [
        {
          id: 'tech-1',
          skills: ['hvac', 'electrical'],
          territories: ['port-of-spain'],
          availability: [{ startMinute: 480, endMinute: 1020 }],
          maxJobs: 4,
          maxMinutes: 360,
        },
      ],
      [
        {
          id: 'job-ac-repair',
          requiredSkills: ['hvac'],
          territory: 'port-of-spain',
          window: { startMinute: 540, endMinute: 630 },
          priority: 10,
        },
        {
          id: 'job-dentistry',
          requiredSkills: ['dentistry'],
          territory: 'port-of-spain',
          window: { startMinute: 660, endMinute: 720 },
          priority: 5,
        },
      ],
    );

    expect(schedule.assignments).toHaveLength(1);
    expect(schedule.assignments[0].jobId).toBe('job-ac-repair');
    expect(schedule.assignments[0].workerId).toBe('tech-1');
    expect(schedule.unassigned).toEqual([{ jobId: 'job-dentistry', reason: 'NO_SKILL_MATCH' }]);

    const health = optimizer.computeScheduleHealthScore(80, 10);
    expect(health.score).toBe(84.5);
    expect(health.band).toBe('HEALTHY');
  });

  it('BusinessGraphService wires computeDeterministicBusinessHealth, forecastAndDetectAnomalies & computeOperationalBlastRadius', () => {
    const graphSvc = new BusinessGraphService({} as never);

    const snapshot = {
      businessId: 'biz-det-1',
      businessName: 'Continental HVAC',
      industry: 'hvac',
      currency: 'TTD',
      generatedAt: new Date().toISOString(),
      contacts: { total: 50, byStatus: {}, recentCount: 10, staleLeadCount: 2, topClients: [] },
      revenue: {
        totalCollected: 9000,
        outstandingAmount: 1000,
        outstandingCount: 1,
        overdueCount: 0,
        overdueAmount: 0,
        monthlyRevenue: 9000,
        averageInvoiceValue: 1000,
      },
      bookings: { upcomingCount: 8, completedThisMonth: 20, cancelledThisMonth: 1, utilizationRate: 80 },
      expenses: { totalThisMonth: 3000, topCategories: [], budgetUtilization: 70 },
      projects: { activeCount: 3, overdueTaskCount: 0, completionRate: 90 },
      content: { draftPostCount: 0, scheduledPostCount: 2, draftCampaignCount: 0 },
      automations: { activeCount: 4, disabledCount: 0, totalRuns: 25 },
      storefront: { activeProductCount: 12, averagePrice: 400 },
      momentumScore: 84,
      healthIndicators: [],
    } as unknown as BusinessGraphSnapshot;

    const health = graphSvc.computeDeterministicBusinessHealth(snapshot);
    expect(health.score).toBe(89.5);
    expect(health.band).toBe('STRONG');

    const stats = graphSvc.forecastAndDetectAnomalies([100, 102, 99, 101, 100, 98, 101, 260], 2, 2.0);
    expect(stats.forecast.forecast).toHaveLength(2);
    expect(stats.anomalies.anomalies.length).toBeGreaterThanOrEqual(1);
    expect(stats.anomalies.anomalies[0].direction).toBe('HIGH');

    const blast = graphSvc.computeOperationalBlastRadius(
      [
        { from: 'supplier:trane', to: 'sku:compressor-3t', relation: 'SUPPLIES' },
        { from: 'sku:compressor-3t', to: 'job:hvac-402', relation: 'REQUIRED_BY' },
        { from: 'job:hvac-402', to: 'invoice:inv-402', relation: 'BILLS' },
      ],
      'supplier:trane',
    );
    expect(blast.totalImpacted).toBe(3);
    expect(blast.impacted.map((n) => n.nodeId)).toEqual([
      'sku:compressor-3t',
      'job:hvac-402',
      'invoice:inv-402',
    ]);
  });
});
