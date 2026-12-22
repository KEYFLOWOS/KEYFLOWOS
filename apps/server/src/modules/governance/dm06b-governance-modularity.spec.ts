import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MeetingSecretaryService } from './meeting-secretary.service';
import { MeetingDigestBriefingDelegate } from './meeting-digest-and-briefing.delegate';
import { RelationshipCrmService } from './relationship-crm.service';

/**
 * DM-06B Modularity & Facade Parity Proof
 *
 * Research grounding:
 * - Parnas (1972) & Evans (2003): separate domain constants/validators and digest builders
 *   from NestJS orchestration services.
 * - Fowler (2018): Extract Class (`MeetingDigestBriefingDelegate`) behind unchanged DI facade.
 */
describe('DM-06B Governance Services Modularity', () => {
  it('preserves full public facade methods on MeetingSecretaryService and RelationshipCrmService', () => {
    expect(typeof MeetingDigestBriefingDelegate.prototype.buildDeterministicDigest).toBe('function');
    expect(typeof MeetingDigestBriefingDelegate.prototype.buildBriefingsFromState).toBe('function');

    for (const method of [
      'listMeetings',
      'getMeeting',
      'startRecordingSession',
      'appendTranscriptSegments',
      'digestMeeting',
      'buildStakeholderBriefings',
      'finalizeAndDistribute',
    ] as const) {
      expect(typeof MeetingSecretaryService.prototype[method]).toBe('function');
    }

    for (const method of [
      'listCaregiverLinks',
      'linkCaregiverRelationship',
      'revokeCaregiverRelationship',
      'upsertB2bAccountProfile',
      'evaluateB2bPricing',
      'listReferrals',
      'createInterEntityReferral',
      'updateReferralStatus',
    ] as const) {
      expect(typeof RelationshipCrmService.prototype[method]).toBe('function');
    }
  });

  it('keeps every decomposed governance file under 800 lines', () => {
    const files = [
      'meeting-secretary.service.ts',
      'meeting-secretary.domain.ts',
      'meeting-digest-and-briefing.delegate.ts',
      'relationship-crm.service.ts',
      'relationship-crm.domain.ts',
    ];
    for (const fileName of files) {
      const lines = fs.readFileSync(path.join(__dirname, fileName), 'utf8').split('\n').length;
      expect(lines, `${fileName} exceeded 800-line ceiling`).toBeLessThan(800);
    }
  });
});
