import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { AiUsageService } from '../../ai/ai-usage.service';
import type { ImpactLevel, WeakSignal } from './intuition.types';

export type CollectTextCorpusFn = (
  businessId: string,
  since: Date,
) => Promise<Array<{ source: string; text: string; timestamp: Date }>>;

/**
 * Linguistic weak-signal detection delegate (keyword surges + AI semantic clustering).
 */
export class LinguisticSignalsDelegate {
  constructor(
    private readonly aiUsage: AiUsageService,
    private readonly collectTextCorpus: CollectTextCorpusFn,
    private readonly logger: Logger,
  ) {}

  async detectLinguisticSignals(
    businessId: string,
    lookbackMs = 14 * 24 * 60 * 60 * 1000,
  ): Promise<WeakSignal[]> {
    const signals: WeakSignal[] = [];
    const since = new Date(Date.now() - lookbackMs); // 14 days

    // Collect text from all sources
    const textCorpus = await this.collectTextCorpus(businessId, since);

    if (textCorpus.length === 0) return signals;

    // Extract keyword frequency vectors
    const keywordFrequencies = this.extractKeywordFrequencies(textCorpus);

    // Find emerging keywords (appearing more frequently than historical baseline)
    const baselineFrequencies = await this.getBaselineKeywordFrequencies(businessId);

    const emergingKeywords: Array<{ word: string; currentFreq: number; baselineFreq: number; ratio: number }> = [];
    for (const [word, currentFreq] of keywordFrequencies.entries()) {
      const baselineFreq = baselineFrequencies.get(word) ?? 0;
      const ratio = baselineFreq === 0 ? currentFreq : currentFreq / baselineFreq;
      if (ratio > 2 && currentFreq >= 3) {
        // At least 2× increase and 3+ occurrences
        emergingKeywords.push({ word, currentFreq, baselineFreq, ratio });
      }
    }

    // Sort by ratio descending
    emergingKeywords.sort((a, b) => b.ratio - a.ratio);

    // Create signals for top emerging keywords
    for (const kw of emergingKeywords.slice(0, 10)) {
      const sources = this.findSourcesForKeyword(textCorpus, kw.word);
      const confidence = Math.min(0.3 + kw.ratio * 0.1, 0.9);

      signals.push({
        id: uuidv4(),
        description: `Emerging keyword "${kw.word}" appearing ${kw.currentFreq}× (${kw.ratio.toFixed(1)}× above baseline) across ${sources.length} sources`,
        sources: [...new Set(sources)],
        confidence,
        trend: 'emerging',
        potentialImpact: kw.ratio > 5 ? 'high' : kw.ratio > 3 ? 'medium' : 'low',
        recommendedInvestigation: `Investigate why "${kw.word}" is being mentioned more frequently. Check if this indicates a product issue, feature request, or market trend.`,
        detectedAt: new Date(),
        category: 'linguistic',
        score: confidence * kw.ratio * 0.2,
        evidence: sources.map((s) => ({
          source: s,
          detail: `Keyword "${kw.word}" frequency: ${kw.currentFreq}`,
          timestamp: new Date(),
          strength: confidence,
        })),
        businessId,
      });
    }

    // Use AI for semantic analysis
    try {
      const aiSignals = await this.aiSemanticAnalysis(businessId, textCorpus);
      signals.push(...aiSignals);
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Proceed without AI enhancement
    }

    return signals;
  }


  private extractKeywordFrequencies(corpus: Array<{ source: string; text: string }>): Map<string, number> {
    const frequencies = new Map<string, number>();

    // Stop words to ignore
    const stopWords = new Set([
      'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
      'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
      'should', 'may', 'might', 'must', 'shall', 'can', 'need', 'dare',
      'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
      'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above',
      'below', 'between', 'out', 'off', 'over', 'under', 'again', 'further',
      'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all',
      'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor',
      'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just',
      'and', 'but', 'if', 'or', 'because', 'until', 'while', 'this', 'that',
      'these', 'those', 'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he',
      'him', 'his', 'she', 'her', 'it', 'its', 'they', 'them', 'their',
    ]);

    for (const item of corpus) {
      const words = item.text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !stopWords.has(w) && !/^\d+$/.test(w));

      for (const word of words) {
        frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
      }
    }

    return frequencies;
  }

  private async getBaselineKeywordFrequencies(businessId: string): Promise<Map<string, number>> {
    // Get historical keyword frequencies (30-60 days ago)
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    const until = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const corpus = await this.collectTextCorpus(businessId, since);
    const filtered = corpus.filter((c) => c.timestamp < until);

    return this.extractKeywordFrequencies(filtered);
  }

  private findSourcesForKeyword(corpus: Array<{ source: string; text: string }>, keyword: string): string[] {
    return corpus.filter((c) => c.text.toLowerCase().includes(keyword.toLowerCase())).map((c) => c.source);
  }

  private async aiSemanticAnalysis(
    businessId: string,
    corpus: Array<{ source: string; text: string; timestamp: Date }>,
  ): Promise<WeakSignal[]> {
    // Sample corpus for AI analysis (avoid token limits)
    const sample = corpus.slice(0, 50).map((c) => `[${c.source}] ${c.text.slice(0, 200)}`).join('\n');

    const prompt = `Analyze this text corpus from a business and identify EMERGING THEMES or CONCERNS that appear across multiple sources.

Text samples:
${sample}

Return JSON array of emerging themes:
[{"theme": "...", "sources": ["..."], "severity": "low|medium|high", "confidence": 0.0-1.0}]`;

    const response = await this.aiUsage.trackAndComplete(
      businessId,
      undefined,
      'intuition-semantic',
      {
        messages: [{ role: 'user' as const, content: prompt }],
      temperature: 0.5, maxTokens: 1000
      },
    );

    const themes = JSON.parse(response.content ?? '[]') as Array<{ theme: string; sources: string[]; severity: string; confidence: number }>;

    return themes.map((t) => ({
      id: uuidv4(),
      description: `AI-detected theme: "${t.theme}" across ${t.sources.length} sources`,
      sources: t.sources,
      confidence: Math.min(t.confidence, 0.9),
      trend: 'emerging',
      potentialImpact: (t.severity as ImpactLevel) ?? 'medium',
      recommendedInvestigation: `Investigate emerging theme "${t.theme}" — appears across multiple communication channels`,
      detectedAt: new Date(),
      category: 'linguistic',
      score: t.confidence * 2,
      evidence: t.sources.map((s) => ({
        source: s,
        detail: `Theme "${t.theme}" detected`,
        timestamp: new Date(),
        strength: t.confidence,
      })),
      businessId,
    }));
  }
}
