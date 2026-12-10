import { describe, expect, it } from 'vitest';
import {
  computeDeterministicHealthScore,
  DeterministicImpactGraph,
  detectZScoreAnomalies,
  forecastHoltLinear,
  solveDispatchSchedule,
} from '@keyflow/shared';

describe('Zero-AI Deterministic Core Engines (LC-D41 Phase 4 — M03/M05/M06)', () => {
  describe('M03: solveDispatchSchedule', () => {
    it('assigns jobs respecting skills, territories, windows, non-overlap, and capacity deterministically', () => {
      const workers = [
        {
          id: 'tech-b',
          skills: ['hvac', 'electrical'],
          territories: ['north'],
          availability: [{ startMinute: 480, endMinute: 1020 }],
          maxJobs: 2,
          maxMinutes: 180,
        },
        {
          id: 'tech-a',
          skills: ['hvac'],
          territories: ['north', 'south'],
          availability: [{ startMinute: 480, endMinute: 1020 }],
          maxJobs: 2,
          maxMinutes: 180,
        },
      ];

      const jobs = [
        {
          id: 'job-urgent-elec',
          requiredSkills: ['hvac', 'electrical'],
          territory: 'north',
          window: { startMinute: 540, endMinute: 660 },
          priority: 10,
        },
        {
          id: 'job-south-hvac',
          requiredSkills: ['hvac'],
          territory: 'south',
          window: { startMinute: 540, endMinute: 600 },
          priority: 5,
        },
        {
          id: 'job-no-skill',
          requiredSkills: ['surgery'],
          territory: 'north',
          window: { startMinute: 600, endMinute: 660 },
        },
        {
          id: 'job-wrong-zone',
          requiredSkills: ['hvac'],
          territory: 'west',
          window: { startMinute: 600, endMinute: 660 },
        },
        {
          id: 'job-over-cap',
          requiredSkills: ['hvac', 'electrical'],
          territory: 'north',
          window: { startMinute: 700, endMinute: 820 },
          priority: 1,
        },
      ];

      const res = solveDispatchSchedule(workers, jobs);
      expect(res.assignments).toEqual([
        { jobId: 'job-urgent-elec', workerId: 'tech-b', window: { startMinute: 540, endMinute: 660 } },
        { jobId: 'job-south-hvac', workerId: 'tech-a', window: { startMinute: 540, endMinute: 600 } },
      ]);
      expect(res.unassigned).toEqual([
        { jobId: 'job-over-cap', reason: 'CAPACITY_EXCEEDED' },
        { jobId: 'job-no-skill', reason: 'NO_SKILL_MATCH' },
        { jobId: 'job-wrong-zone', reason: 'NO_TERRITORY_MATCH' },
      ]);
      expect(res.workerUtilization['tech-b']).toEqual({ jobs: 1, minutes: 120 });
      expect(res.workerUtilization['tech-a']).toEqual({ jobs: 1, minutes: 60 });
    });

    it('rejects overlapping windows on the same worker with NO_AVAILABLE_WINDOW', () => {
      const res = solveDispatchSchedule(
        [
          {
            id: 'doc-1',
            skills: ['cardiology'],
            territories: ['clinic-1'],
            availability: [{ startMinute: 540, endMinute: 720 }],
            maxJobs: 5,
          },
        ],
        [
          {
            id: 'appt-1',
            requiredSkills: ['cardiology'],
            territory: 'clinic-1',
            window: { startMinute: 540, endMinute: 600 },
            priority: 2,
          },
          {
            id: 'appt-overlap',
            requiredSkills: ['cardiology'],
            territory: 'clinic-1',
            window: { startMinute: 570, endMinute: 630 },
            priority: 1,
          },
        ],
      );
      expect(res.assignments.map((a) => a.jobId)).toEqual(['appt-1']);
      expect(res.unassigned).toEqual([{ jobId: 'appt-overlap', reason: 'NO_AVAILABLE_WINDOW' }]);
    });
  });

  describe('M06: Classical Statistics & Anomaly Engine', () => {
    it('forecasts linear growth accurately with Holt double exponential smoothing', () => {
      const out = forecastHoltLinear([100, 120, 140, 160, 180], 3, 0.5, 0.5);
      expect(out.forecast).toEqual([200, 220, 240]);
      expect(out.trend).toBe(20);
    });

    it('detects sharp numeric outliers deterministically via Z-score', () => {
      const res = detectZScoreAnomalies([100, 102, 98, 101, 99, 100, 103, 97, 101, 250], 2.5);
      expect(res.anomalies).toHaveLength(1);
      expect(res.anomalies[0].index).toBe(9);
      expect(res.anomalies[0].direction).toBe('HIGH');
    });

    it('computes bounded deterministic health score with transparent factor attribution', () => {
      const health = computeDeterministicHealthScore([
        { key: 'payment_timeliness', score: 90, weight: 0.5 },
        { key: 'engagement', score: 70, weight: 0.3 },
        { key: 'support_health', score: 100, weight: 0.2 },
      ]);
      expect(health.score).toBe(86);
      expect(health.band).toBe('STRONG');
      expect(health.factors).toHaveLength(3);
    });
  });

  describe('M05: DeterministicImpactGraph', () => {
    it('computes blast radius, shortest path, and topological order deterministically', () => {
      const graph = new DeterministicImpactGraph([
        { from: 'invoice', to: 'ledger_entry', relation: 'POSTS_TO' },
        { from: 'ledger_entry', to: 'cashflow_forecast', relation: 'FEEDS' },
        { from: 'invoice', to: 'customer_balance', relation: 'UPDATES' },
      ]);

      const blast = graph.computeBlastRadius('invoice');
      expect(blast.totalImpacted).toBe(3);
      expect(blast.impacted.map((n) => n.nodeId)).toEqual([
        'customer_balance',
        'ledger_entry',
        'cashflow_forecast',
      ]);
      expect(graph.shortestPath('invoice', 'cashflow_forecast')).toEqual([
        'invoice',
        'ledger_entry',
        'cashflow_forecast',
      ]);

      const topo = graph.topologicalSort();
      expect(topo.hasCycle).toBe(false);
      expect(topo.order[0]).toBe('invoice');
    });

    it('detects cycles explicitly via Kahn algorithm', () => {
      const cyclic = new DeterministicImpactGraph([
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ]);
      const topo = cyclic.topologicalSort();
      expect(topo.hasCycle).toBe(true);
      expect(topo.cycleNodes).toEqual(['a', 'b']);
    });
  });
});
