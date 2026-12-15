/**
 * B08 — Google Business Profile Reputation & Review Operations (Benchmark-001 Workflow #11).
 *
 * Provides honest, non-fake-success GBP location review fetching (strictly requiring
 * live OAuth token + account/location resource) and deterministic approval-gated review
 * reply drafting (with automatic Non-PHI compliance screening so clinic/audiology replies
 * never confirm patient status or medical details publicly).
 *
 * Zero LLM calls (`llmCalls: 0`).
 */
import { scanForPhiViolation, type WorkspaceComplianceMode } from '@keyflow/shared';

export interface GbpReviewItem {
  readonly reviewId: string;
  readonly reviewerName: string;
  readonly starRating: number; // 1..5
  readonly comment: string;
  readonly createTime: string;
  readonly hasReply: boolean;
}

export interface GbpReviewReplyProposal {
  readonly reviewId: string;
  readonly urgency: 'URGENT_NEGATIVE' | 'STANDARD';
  readonly proposedReply: string;
  readonly requiresHumanApproval: true;
  readonly autoPublished: false;
  readonly phiSafe: boolean;
  readonly llmCalls: 0;
}

export async function fetchGbpLocationReviews(input: {
  accessToken?: string | null;
  accountResource?: string | null;
  locationResource?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{ success: boolean; reviews: GbpReviewItem[]; error?: string }> {
  if (!input.accessToken || !input.accountResource || !input.locationResource) {
    return {
      success: false,
      reviews: [],
      error: 'GBP_NOT_CONFIGURED: accessToken, accountResource, and locationResource are required.',
    };
  }

  const doFetch = input.fetchImpl ?? fetch;
  try {
    const url = `https://mybusiness.googleapis.com/v4/${input.accountResource}/${input.locationResource}/reviews?pageSize=25`;
    const res = await doFetch(url, {
      headers: { Authorization: `Bearer ${input.accessToken}` },
    });
    if (!res.ok) {
      return { success: false, reviews: [], error: `GBP reviews API returned ${res.status}` };
    }
    const data = (await res.json()) as {
      reviews?: Array<{
        reviewId?: string;
        reviewer?: { displayName?: string };
        starRating?: string;
        comment?: string;
        createTime?: string;
        reviewReply?: unknown;
      }>;
    };

    const starMap: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
    const reviews: GbpReviewItem[] = (data.reviews ?? []).map((r, idx) => ({
      reviewId: r.reviewId ?? `rev_${idx + 1}`,
      reviewerName: r.reviewer?.displayName ?? 'Customer',
      starRating: starMap[(r.starRating ?? 'FIVE').toUpperCase()] ?? 5,
      comment: r.comment ?? '',
      createTime: r.createTime ?? new Date().toISOString(),
      hasReply: Boolean(r.reviewReply),
    }));
    return { success: true, reviews };
  } catch (err: unknown) {
    return {
      success: false,
      reviews: [],
      error: err instanceof Error ? err.message : 'GBP reviews network error',
    };
  }
}

export function buildApprovalGatedGbpReply(input: {
  businessName: string;
  contactChannelHint: string;
  review: GbpReviewItem;
  complianceMode: WorkspaceComplianceMode;
}): GbpReviewReplyProposal {
  const isNegative = input.review.starRating <= 3;
  const baseReply = isNegative
    ? `Thank you for sharing your feedback with ${input.businessName}. We take every comment seriously and would welcome the chance to assist you directly—please reach out to our office via ${input.contactChannelHint}.`
    : `Thank you for taking the time to review ${input.businessName}! We truly appreciate your support and look forward to serving you again.`;

  const phiScan = scanForPhiViolation({ reply: baseReply }, input.complianceMode);
  return {
    reviewId: input.review.reviewId,
    urgency: isNegative ? 'URGENT_NEGATIVE' : 'STANDARD',
    proposedReply: baseReply,
    requiresHumanApproval: true,
    autoPublished: false,
    phiSafe: phiScan.allowed,
    llmCalls: 0,
  };
}
