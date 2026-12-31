import { BadRequestException, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  applyDeclarativeWebhookMapping,
  buildStandardWebhookSigningPayload,
  calculatePortfolioSavings,
  evaluateAppGraduationReadiness,
  isStandardWebhookTimestampFresh,
  parseStandardWebhookSignatureHeader,
  REPLACEABLE_APP_CATEGORIES,
  STANDARD_WEBHOOK_DEFAULT_TOLERANCE_SECONDS,
  STANDARD_WEBHOOK_HEADERS,
  validateStandardWebhookSecret,
  type AppGraduationAssessment,
  type AppGraduationInput,
  type PortfolioSavingsSummary,
  type ReplaceableAppCategory,
  type WebhookMappingExecutionResult,
  type WebhookMappingTemplate,
} from '@keyflow/shared';

export type WebhookFetchFn = typeof globalThis.fetch;

const DISPATCH_TIMEOUT_MS = 10_000;

export interface SignedStandardWebhookHeaders {
  readonly 'webhook-id': string;
  readonly 'webhook-timestamp': string;
  readonly 'webhook-signature': string;
}

export interface StandardWebhookSignResult {
  readonly headers: SignedStandardWebhookHeaders;
  readonly signature: string;
}

export interface StandardWebhookVerifyResult {
  readonly verified: boolean;
  readonly reason?: string;
}

export interface StandardWebhookDispatchResult {
  readonly ok: boolean;
  readonly status: number;
  readonly webhookId: string;
  readonly timestampSeconds: number;
}

export interface GraduationCatalogResponse {
  readonly categories: readonly ReplaceableAppCategory[];
  readonly totalMonthlyLowCents: number;
  readonly totalMonthlyHighCents: number;
  readonly totalAnnualLowCents: number;
  readonly totalAnnualHighCents: number;
}

export interface PortfolioGraduationEvaluation {
  readonly assessments: readonly AppGraduationAssessment[];
  readonly summary: PortfolioSavingsSummary;
}

function assertSafeOutboundWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException('Outbound webhook targetUrl must be a valid HTTPS URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('Outbound webhook targetUrl must use HTTPS');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    throw new BadRequestException(`Outbound webhook host "${host}" is blocked by SSRF policy`);
  }
  return parsed.href;
}

function deriveHmacKeyBuffer(secret: string): Buffer {
  const check = validateStandardWebhookSecret(secret);
  if (!check.ok || !check.normalizedSecret) {
    throw new BadRequestException(check.error ?? 'Invalid Standard Webhook secret');
  }
  return check.isBase64Prefixed
    ? Buffer.from(check.normalizedSecret, 'base64')
    : Buffer.from(check.normalizedSecret, 'utf8');
}

/**
 * UH-09 — Standard Webhooks v1 Signer/Verifier, Zero-Eval Declarative Mapper,
 * and App Graduation Readiness + Fail-Closed Decommission Service.
 */
@Injectable()
export class StandardWebhooksGraduationService {
  signStandardWebhook(params: {
    readonly webhookId: string;
    readonly timestampSeconds: number;
    readonly rawBody: string;
    readonly secret: string;
  }): StandardWebhookSignResult {
    const keyBuf = deriveHmacKeyBuffer(params.secret);
    const signingPayload = buildStandardWebhookSigningPayload(
      params.webhookId,
      params.timestampSeconds,
      params.rawBody,
    );
    const digestB64 = createHmac('sha256', keyBuf)
      .update(signingPayload, 'utf8')
      .digest('base64');
    const signature = `v1,${digestB64}`;

    return {
      signature,
      headers: {
        [STANDARD_WEBHOOK_HEADERS.id]: params.webhookId.trim(),
        [STANDARD_WEBHOOK_HEADERS.timestamp]: String(params.timestampSeconds),
        [STANDARD_WEBHOOK_HEADERS.signature]: signature,
      },
    };
  }

  verifyStandardWebhook(params: {
    readonly webhookId: string;
    readonly timestampSeconds: number;
    readonly rawBody: string;
    readonly signatureHeader: string | undefined;
    readonly secret: string;
    readonly nowSeconds?: number;
    readonly toleranceSeconds?: number;
  }): StandardWebhookVerifyResult {
    const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    const tolerance = params.toleranceSeconds ?? STANDARD_WEBHOOK_DEFAULT_TOLERANCE_SECONDS;

    if (!isStandardWebhookTimestampFresh(params.timestampSeconds, now, tolerance)) {
      return {
        verified: false,
        reason: `Webhook timestamp outside ±${tolerance}s replay window`,
      };
    }

    const secretCheck = validateStandardWebhookSecret(params.secret);
    if (!secretCheck.ok) {
      return { verified: false, reason: secretCheck.error };
    }

    const candidateSigs = parseStandardWebhookSignatureHeader(params.signatureHeader);
    if (candidateSigs.length === 0) {
      return { verified: false, reason: 'Missing or malformed v1 webhook-signature header' };
    }

    let expectedB64: string;
    try {
      const signed = this.signStandardWebhook({
        webhookId: params.webhookId,
        timestampSeconds: params.timestampSeconds,
        rawBody: params.rawBody,
        secret: params.secret,
      });
      expectedB64 = signed.signature.slice('v1,'.length);
    } catch (err: unknown) {
      return {
        verified: false,
        reason: err instanceof Error ? err.message : 'Unable to compute expected signature',
      };
    }

    const expectedBuf = Buffer.from(expectedB64, 'utf8');
    for (const candidate of candidateSigs) {
      const providedBuf = Buffer.from(candidate, 'utf8');
      if (
        providedBuf.length === expectedBuf.length &&
        timingSafeEqual(providedBuf, expectedBuf)
      ) {
        return { verified: true };
      }
    }

    return { verified: false, reason: 'Standard Webhook v1 signature mismatch' };
  }

  async dispatchStandardWebhook(params: {
    readonly targetUrl: string;
    readonly webhookId: string;
    readonly eventType: string;
    readonly payload: Record<string, unknown>;
    readonly secret: string;
    readonly nowSeconds?: number;
    readonly fetchFn?: WebhookFetchFn;
  }): Promise<StandardWebhookDispatchResult> {
    const safeUrl = assertSafeOutboundWebhookUrl(params.targetUrl);
    const timestampSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    const envelope = {
      type: params.eventType,
      timestamp: new Date(timestampSeconds * 1000).toISOString(),
      data: params.payload,
    };
    const rawBody = JSON.stringify(envelope);
    const signed = this.signStandardWebhook({
      webhookId: params.webhookId,
      timestampSeconds,
      rawBody,
      secret: params.secret,
    });

    const fetchFn = params.fetchFn ?? globalThis.fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DISPATCH_TIMEOUT_MS);
    try {
      const res = await fetchFn(safeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...signed.headers,
        },
        body: rawBody,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new BadRequestException(`Outbound Standard Webhook failed with HTTP ${res.status}`);
      }
      return {
        ok: true,
        status: res.status,
        webhookId: params.webhookId,
        timestampSeconds,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  previewDeclarativeWebhookMapping(params: {
    readonly template: WebhookMappingTemplate;
    readonly payload: unknown;
    readonly verifySignature?: {
      readonly webhookId: string;
      readonly timestampSeconds: number;
      readonly rawBody: string;
      readonly signatureHeader: string;
      readonly secret: string;
      readonly nowSeconds?: number;
    };
  }): {
    readonly signature?: StandardWebhookVerifyResult;
    readonly mapping: WebhookMappingExecutionResult;
  } {
    let signature: StandardWebhookVerifyResult | undefined;
    if (params.verifySignature) {
      signature = this.verifyStandardWebhook(params.verifySignature);
      if (!signature.verified) {
        return {
          signature,
          mapping: {
            ok: false,
            eventType: null,
            idempotencyKey: null,
            mapped: {},
            missingRequiredFields: [],
            errors: [signature.reason ?? 'Signature verification failed'],
          },
        };
      }
    }

    const mapping = applyDeclarativeWebhookMapping(params.template, params.payload);
    return { signature, mapping };
  }

  getGraduationCatalog(): GraduationCatalogResponse {
    const totalMonthlyLowCents = REPLACEABLE_APP_CATEGORIES.reduce(
      (sum, c) => sum + c.monthlyLowCents,
      0,
    );
    const totalMonthlyHighCents = REPLACEABLE_APP_CATEGORIES.reduce(
      (sum, c) => sum + c.monthlyHighCents,
      0,
    );
    return {
      categories: REPLACEABLE_APP_CATEGORIES,
      totalMonthlyLowCents,
      totalMonthlyHighCents,
      totalAnnualLowCents: totalMonthlyLowCents * 12,
      totalAnnualHighCents: totalMonthlyHighCents * 12,
    };
  }

  evaluatePortfolioGraduation(
    inputs: readonly AppGraduationInput[],
  ): PortfolioGraduationEvaluation {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new BadRequestException('At least one replaceable app entry is required for evaluation');
    }
    const assessments = inputs.map((entry) => {
      try {
        return evaluateAppGraduationReadiness(entry);
      } catch (err: unknown) {
        throw new BadRequestException(err instanceof Error ? err.message : String(err));
      }
    });
    const summary = calculatePortfolioSavings(assessments);
    return { assessments, summary };
  }

  requestDecommissionPlan(input: AppGraduationInput): {
    readonly approved: boolean;
    readonly assessment: AppGraduationAssessment;
    readonly decommissionId: string;
  } {
    let assessment: AppGraduationAssessment;
    try {
      assessment = evaluateAppGraduationReadiness(input);
    } catch (err: unknown) {
      throw new BadRequestException(err instanceof Error ? err.message : String(err));
    }
    if (!assessment.canDecommission) {
      const failedGates = assessment.gates
        .filter((g) => !g.passed)
        .map((g) => `${g.gateId}: ${g.reason}`);
      throw new BadRequestException(
        `GRADUATION_GATES_UNMET: Cannot decommission ${assessment.legacyAppName} until all 4 gates pass (${failedGates.join('; ')})`,
      );
    }
    return {
      approved: true,
      assessment,
      decommissionId: `decomm_${assessment.categoryId}_${Date.now()}`,
    };
  }
}
