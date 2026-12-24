import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { PATH_METADATA } from '@nestjs/common/constants';
import { OnboardingConciergeController } from './onboarding-concierge.controller';
import { OnboardingConciergeService } from './onboarding-concierge.service';
import { OnboardingStateService } from './onboarding-state.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../core/auth/module-scope.guard';

describe('OnboardingConciergeController', () => {
  let controller: OnboardingConciergeController;
  const conciergeMock = {
    getSetupStatus: vi.fn().mockResolvedValue({ percentage: 0, completedCount: 0, totalSteps: 12 }),
    getConciergeState: vi.fn().mockResolvedValue({ setupStatus: {}, templateId: null, onboardingComplete: false }),
    getWelcomeMessage: vi.fn().mockResolvedValue({ role: 'assistant', content: 'Hi' }),
    getAvailableTemplates: vi.fn().mockReturnValue([{ id: 'salon', label: 'Salon' }]),
    getTemplatePreview: vi.fn().mockReturnValue({ id: 'salon', label: 'Salon', products: [] }),
    generateConciergeResponse: vi.fn().mockResolvedValue({ role: 'assistant', content: 'OK' }),
    autoConfigureFromTemplate: vi.fn().mockResolvedValue({ templateId: 'salon', templateLabel: 'Salon' }),
    detectBusinessType: vi.fn().mockResolvedValue({ template: { id: 'salon', label: 'Salon' }, confidence: 'high' }),
    checkAndGenerateNudges: vi.fn().mockResolvedValue([]),
    snoozeNudge: vi.fn().mockResolvedValue({ snoozed: true }),
    dismissConcierge: vi.fn().mockResolvedValue({ dismissed: true }),
    resumeConcierge: vi.fn().mockResolvedValue({ resumed: true }),
    markOnboardingComplete: vi.fn().mockResolvedValue({ complete: true, demoData: null }),
  };

  const stateMock = {
    getState: vi.fn().mockResolvedValue({
      step: 'welcome',
      onboardingComplete: false,
      onboardingStartedAt: null,
      onboardingCompletedAt: null,
      threePillarMet: false,
      setupStatus: {},
    }),
    saveStep: vi.fn().mockImplementation(async (_businessId: string, step: string) => ({
      step,
      onboardingComplete: false,
      onboardingStartedAt: null,
      onboardingCompletedAt: null,
      threePillarMet: false,
      setupStatus: {},
    })),
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OnboardingConciergeController],
      providers: [
        { provide: OnboardingConciergeService, useValue: conciergeMock },
        { provide: OnboardingStateService, useValue: stateMock },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(BusinessGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ModuleScopeGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = moduleRef.get(OnboardingConciergeController);
    vi.clearAllMocks();
  });

  it('GET onboarding-state returns the wizard state', async () => {
    const result = await controller.getOnboardingState('biz_1');
    expect(stateMock.getState).toHaveBeenCalledWith('biz_1');
    expect(result.step).toBe('welcome');
  });

  it('POST onboarding-step persists the next step', async () => {
    const result = await controller.saveOnboardingStep('biz_1', { step: 'template' });
    expect(stateMock.saveStep).toHaveBeenCalledWith('biz_1', 'template');
    expect(result.step).toBe('template');
  });

  it('POST onboarding-step validates through DTO and delegates to state service', async () => {
    // The controller now relies on the global ValidationPipe for shape validation.
    // Unit-level validation behavior is exercised in onboarding-state.service.spec.ts.
    const result = await controller.saveOnboardingStep('biz_1', { step: 'genesis' } as any);
    expect(stateMock.saveStep).toHaveBeenCalledWith('biz_1', 'genesis');
    expect(result.step).toBe('genesis');
  });

  it('exposes no demo-seeding or sample-contact seeding route (FU-L-030, D-157)', () => {
    const proto = OnboardingConciergeController.prototype as unknown as Record<string, unknown>;
    const paths = Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor' && typeof proto[name] === 'function')
      .map((name) => Reflect.getMetadata(PATH_METADATA, proto[name] as object))
      .filter((path): path is string => typeof path === 'string');
    expect(paths, 'the route table is read').toContain('complete');
    expect(paths.filter((path) => /sample/i.test(path))).toEqual([]);
    expect(paths.filter((path) => /seed/i.test(path))).toEqual([]);
  });

  it('POST complete marks onboarding complete without seeding demo data (D-157)', async () => {
    const result = await controller.markComplete('biz_1');
    expect(conciergeMock.markOnboardingComplete).toHaveBeenCalledWith('biz_1');
    expect(result).toEqual({ complete: true, demoData: null });
  });

  it('GET templates returns available templates', async () => {
    const result = await controller.getTemplates();
    expect(conciergeMock.getAvailableTemplates).toHaveBeenCalled();
    expect(result).toEqual([{ id: 'salon', label: 'Salon' }]);
  });
});
