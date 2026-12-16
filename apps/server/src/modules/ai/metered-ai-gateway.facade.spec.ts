import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { MeteredAiGatewayFacade } from './metered-ai-gateway.facade';

describe('MeteredAiGatewayFacade (LC-D41 Wave 8 & U05-R1 — EG-013, EG-014 & LC-D40a)', () => {
  it('LC-D40a negative control: rejects M11 invocation lacking >=20-char llmJustification before touching LLM or credits', async () => {
    const complete = vi.fn();
    const checkCredits = vi.fn();
    const facade = new MeteredAiGatewayFacade({ complete }, { checkCredits });

    await expect(
      facade.invoke({
        businessId: 'biz_1',
        operationId: 'email_draft',
        purpose: 'draft_email',
        llmJustification: 'too short',
        request: { prompt: 'hi' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  it('U05-R1 negative control: rejects DETERMINISTIC_ONLY operation BEFORE checking credits (credits never authorize ineligible ops)', async () => {
    const complete = vi.fn();
    const checkCredits = vi.fn().mockResolvedValue({
      allowed: true,
      used: 0,
      limit: 1000,
      remaining: 1000,
      isUnlimited: true,
    });
    const facade = new MeteredAiGatewayFacade({ complete }, { checkCredits });

    await expect(
      facade.invoke({
        businessId: 'biz_1',
        operationId: 'bookings_no_show_predictor',
        purpose: 'predict_no_shows',
        llmJustification: 'Attempting to override deterministic Empirical Bayes no-show predictor with LLM reasoning.',
        request: { prompt: 'predict no shows' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  it('EG-013/EG-014 negative control: blocks LLM dispatch with ForbiddenException when monthly credits are exhausted', async () => {
    const complete = vi.fn();
    const checkCredits = vi.fn().mockResolvedValue({
      allowed: false,
      used: 100,
      limit: 100,
      remaining: 0,
      isUnlimited: false,
    });
    const facade = new MeteredAiGatewayFacade({ complete }, { checkCredits });

    await expect(
      facade.invoke({
        businessId: 'biz_free',
        operationId: 'email_draft',
        purpose: 'open_ended_copywriting',
        llmJustification: 'Free-form customer marketing copywriting cannot be synthesized deterministically by M01-M10.',
        request: { prompt: 'Write welcome note' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(checkCredits).toHaveBeenCalledWith('biz_free', 1);
    expect(complete).not.toHaveBeenCalled();
  });

  it('invokes underlying LLM port and returns sealed authorizationGrant + metering metadata when justified and within quota', async () => {
    const complete = vi.fn().mockResolvedValue({ text: 'Welcome aboard!' });
    const checkCredits = vi.fn().mockResolvedValue({
      allowed: true,
      used: 12,
      limit: 500,
      remaining: 488,
      isUnlimited: false,
    });
    const facade = new MeteredAiGatewayFacade({ complete }, { checkCredits });

    const out = await facade.invoke({
      businessId: 'biz_pro',
      operationId: 'email_draft',
      purpose: 'open_ended_copywriting',
      llmJustification: 'Natural-language personalized tone adaptation requires generative synthesis beyond M01-M10.',
      creditsNeeded: 2,
      request: { prompt: 'Draft welcome note' },
    });

    expect(checkCredits).toHaveBeenCalledWith('biz_pro', 2);
    expect(complete).toHaveBeenCalledWith({ prompt: 'Draft welcome note' }, out.authorizationGrant);
    expect(out.response).toEqual({ text: 'Welcome aboard!' });
    expect(out.metering.remainingBeforeCall).toBe(488);
    expect(out.authorizationGrant.operationId).toBe('email_draft');
    expect(out.authorizationGrant.budgetBound).toBe(true);
  });
});
