import { describe, it, expect, vi } from 'vitest';
import {
  buildApprovalGatedGbpReply,
  fetchGbpLocationReviews,
} from './google-business-profile-ops';
import { buildBoundedShortVideoRenderJob } from './short-video-render-bridge';
import { runResearchSurveillanceMission } from './research-surveillance-mission';

describe('B08: GBP Reputation Ops, Bounded Short-Video Render Bridge & Research Surveillance Missions', () => {
  it('fetchGbpLocationReviews refuses missing credentials honestly and parses live review payloads', async () => {
    const missing = await fetchGbpLocationReviews({ accessToken: null });
    expect(missing.success).toBe(false);
    expect(missing.error).toContain('GBP_NOT_CONFIGURED');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        reviews: [
          {
            reviewId: 'gbp_rev_1',
            reviewer: { displayName: 'D. Persad' },
            starRating: 'TWO',
            comment: 'Waited 20 minutes for follow-up call.',
            createTime: '2026-12-14T15:00:00Z',
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const live = await fetchGbpLocationReviews({
      accessToken: 'tok_live',
      accountResource: 'accounts/123',
      locationResource: 'locations/456',
      fetchImpl: mockFetch,
    });
    expect(live.success).toBe(true);
    expect(live.reviews.length).toBe(1);
    expect(live.reviews[0].starRating).toBe(2);

    const draft = buildApprovalGatedGbpReply({
      businessName: 'Caribbean Hearing Solutions',
      contactChannelHint: 'our front desk',
      review: live.reviews[0],
      complianceMode: 'NON_PHI_PRACTICE',
    });
    expect(draft.urgency).toBe('URGENT_NEGATIVE');
    expect(draft.requiresHumanApproval).toBe(true);
    expect(draft.autoPublished).toBe(false);
    expect(draft.phiSafe).toBe(true);
    expect(draft.llmCalls).toBe(0);
  });

  it('Short-Video Render Bridge accepts bounded HTTPS 9:16 spec and rejects shell injection, oversized duration, or PHI caption', () => {
    const ok = buildBoundedShortVideoRenderJob({
      businessId: 'biz_chs',
      assetId: 'vid_01',
      aspectRatio: '9:16',
      durationSec: 30,
      headlineOverlay: 'Book Your Free Hearing Check Today',
      sourceMediaUrl: 'https://cdn.keyflowos.com/media/clip1.mp4',
      complianceMode: 'NON_PHI_PRACTICE',
    });
    expect(ok.accepted).toBe(true);
    expect(ok.widthPx).toBe(1080);
    expect(ok.heightPx).toBe(1920);
    expect(ok.runsOffCriticalPath).toBe(true);
    expect(ok.ffmpegArgs).toContain('libx264');

    const bad = buildBoundedShortVideoRenderJob({
      businessId: 'biz_chs',
      assetId: 'vid_bad',
      aspectRatio: '9:16',
      durationSec: 240,
      headlineOverlay: 'Patient diagnosis ICD-10 $(rm -rf /)',
      sourceMediaUrl: 'http://insecure.example/clip.mp4',
      complianceMode: 'NON_PHI_PRACTICE',
    });
    expect(bad.accepted).toBe(false);
    expect(bad.rejectionReasons.length).toBeGreaterThanOrEqual(3);
    expect(bad.ffmpegArgs).toEqual([]);
  });

  it('Research Surveillance Mission generates approval-gated pricing, gap, and reputation proposals with 0 LLM calls', () => {
    const report = runResearchSurveillanceMission({
      businessId: 'biz_chs',
      observations: [
        {
          observationId: 'obs_1',
          competitorName: 'Island Audio Clinic',
          offeringName: 'Bilateral ITE Fitting',
          observedPriceCents: 1_000_000,
          ourPriceCents: 800_000,
          averageRating: 3.4,
          observedGapTag: '6-month cleaning follow-up',
        },
      ],
    });
    expect(report.llmCalls).toBe(0);
    expect(report.proposals.length).toBe(3);
    expect(report.proposals.every((p) => p.requiresApproval && !p.autoExecuted)).toBe(true);
  });
});
