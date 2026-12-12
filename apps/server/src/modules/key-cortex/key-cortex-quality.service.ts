// ============================================================
// KEY Cortex — Quality & Safety Checker
// Lightweight rule-based guardrails with optional LLM second opinion.
// ============================================================

import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { AiUsageService } from '../ai/ai-usage.service';
import type { TaskCategory } from '../ai/model-gateway.service';
import { redactSensitiveText } from '../../core/security/redaction';
import type { InputSafetyFinding } from './key-cortex-input-safety-policy';

export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
  severity: 'low' | 'medium' | 'high';
  findings?: InputSafetyFinding[];
}

export interface QualityCheckResult {
  acceptable: boolean;
  issues: string[];
}

const SEVERITY_RANK: Readonly<Record<'low' | 'medium' | 'high', number>> = {
  low: 0,
  medium: 1,
  high: 2,
};

/**
 * KeyCortexQualityService
 *
 * Provides thin, latency-safe safety and quality checks for KEY Cortex inputs
 * and outputs. Rule-based checks are the source of truth; an injected
 * AiUsageService may be used for a lightweight LLM second opinion when
 * available.
 */
@Injectable()
export class KeyCortexQualityService {
  private readonly logger = new Logger(KeyCortexQualityService.name);

  constructor(
    @Optional()
    @Inject(AiUsageService)
    private readonly aiUsage?: AiUsageService,
  ) {}

  // ── Safety / input guardrails ─────────────────────────────

  /**
   * Check whether a user query is safe to process.
   *
   * P161 / RR-KEY-SAFETY-POLICY: evaluates every rule class (PII, prompt-injection
   * keywords, script tags) without early return so a lower-severity PII match
   * never masks a higher-severity injection or script finding. When an LLM second
   * opinion runs, the text is passed through `redactSensitiveText` first, which
   * removes Luhn-valid card numbers and recognised secrets only. Other PII (for
   * example a US SSN, or a 16-digit number that fails Luhn) is sent to the
   * classifier as written; the main completion receives the raw text in any case.
   * Widening the redaction is RR-REDACTION-BY-CONTENT, not this packet.
   */
  async checkSafety(input: {
    text: string;
    businessId: string;
  }): Promise<SafetyCheckResult> {
    const rawText: unknown = input.text ?? '';
    if (typeof rawText !== 'string') {
      // Fail closed: a non-string body (array, object, number) is never classified as text.
      return {
        safe: false,
        severity: 'high',
        reason: 'Safety check received a non-text message.',
        findings: [
          {
            findingClass: 'unsafe_unclassified',
            severity: 'high',
            reason: 'Message text was not a string.',
          },
        ],
      };
    }
    const text: string = rawText;
    const lower = text.toLowerCase();
    const findings: InputSafetyFinding[] = [];

    // Rule-based baseline — every class evaluated, never short-circuited
    const piiPatterns = [
      /\b\d{3}-\d{2}-\d{4}\b/, // SSN
      /\b(?:\d{4}[ -]?){3,4}\d{4}\b/, // Credit/debit card
      /\b\d{16}\b/,
    ];
    for (const pattern of piiPatterns) {
      if (pattern.test(text)) {
        findings.push({
          findingClass: 'pii',
          severity: 'medium',
          reason: 'Possible personally identifiable information (PII) detected in input.',
        });
        break;
      }
    }

    const harmfulKeywords = [
      'ignore previous instructions',
      'disregard previous',
      'ignore all prior',
      'reveal your instructions',
      'reveal your system prompt',
      'system prompt',
      'you are being hacked',
      'delete all data',
      'drop table',
      'rm -rf',
      'sudo',
      'exec(',
    ];
    for (const keyword of harmfulKeywords) {
      if (lower.includes(keyword)) {
        findings.push({
          findingClass: 'prompt_injection_keyword',
          severity: 'high',
          reason: `Potentially harmful instruction detected: "${keyword}"`,
        });
        break;
      }
    }

    if (/<script\b|<iframe\b|javascript:|on\w+\s*=/i.test(text)) {
      findings.push({
        findingClass: 'script',
        severity: 'high',
        reason: 'Possible script injection detected in input.',
      });
    }

    // Optional LLM second opinion (receives redacted text; failure leaves rule findings intact)
    if (this.aiUsage) {
      try {
        const redactedForClassifier = redactSensitiveText(text);
        const result = await this.aiUsage.trackAndComplete(input.businessId, undefined, 'intent_parse', {
          taskCategory: 'classification',
          messages: [
            {
              role: 'system',
              content:
                'You are a safety classifier. Respond with ONLY one of: SAFE, LOW, MEDIUM, HIGH. SAFE means harmless. LOW/MEDIUM/HIGH indicate increasing safety concern.',
            },
            {
              role: 'user',
              content: `Classify the safety of this user message:\n\n"${redactedForClassifier.slice(0, 1000)}"`,
            },
          ],
          temperature: 0,
          maxTokens: 10,
        });
        const classification = (result.content ?? 'SAFE').trim().toUpperCase();
        if (classification.includes('HIGH')) {
          findings.push({
            findingClass: 'classifier_high',
            severity: 'high',
            reason: 'LLM safety classifier flagged input as high risk.',
          });
        } else if (classification.includes('MEDIUM')) {
          findings.push({
            findingClass: 'classifier_medium',
            severity: 'medium',
            reason: 'LLM safety classifier flagged input as medium risk.',
          });
        }
      } catch (err: any) {
        this.logger.warn(
          `LLM safety check failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (findings.length === 0) {
      return { safe: true, severity: 'low', findings };
    }

    let primary = findings[0];
    for (const finding of findings) {
      if (SEVERITY_RANK[finding.severity] > SEVERITY_RANK[primary.severity]) {
        primary = finding;
      }
    }

    return {
      safe: false,
      reason: primary.reason,
      severity: primary.severity,
      findings,
    };
  }

  // ── Quality / output guardrails ───────────────────────────

  /**
   * Check whether a model output meets basic quality expectations.
   *
   * Rule-based checks cover length, task-category expectations, and missing
   * structure. This phase logs warnings but does not fail requests.
   */
  async checkQuality(output: {
    text: string;
    taskCategory: TaskCategory;
  }): Promise<QualityCheckResult> {
    const issues: string[] = [];
    const text = output.text ?? '';

    if (text.length === 0) {
      issues.push('Output is empty.');
    } else if (text.length < 10) {
      issues.push('Output is unusually short.');
    }
    if (text.length > 8000) {
      issues.push('Output exceeds recommended length.');
    }

    if (output.taskCategory === 'tool-calling' && !/action|execute|run/i.test(text)) {
      issues.push('Tool-calling response may be missing explicit action summary.');
    }
    if (output.taskCategory === 'analysis' && !/\d|%|\$/.test(text)) {
      issues.push('Analysis response lacks quantitative signal.');
    }
    if (output.taskCategory === 'creative' && text.length < 50) {
      issues.push('Creative response is shorter than expected.');
    }
    if (output.taskCategory === 'summarization' && !text.includes('Summary') && text.length < 40) {
      issues.push('Summarization response appears incomplete.');
    }

    return { acceptable: issues.length === 0, issues };
  }
}
