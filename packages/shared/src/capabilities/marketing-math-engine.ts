/**
 * Deterministic Marketing Statistics, Subject-Line/Deliverability Linter,
 * Audience Cohort Engine, and Lead-Form Conversion Friction Scorer
 *
 * LC-D40a: Replaces wasteful LLM calls for pure math, statistical hypothesis testing
 * (Wilson Score CI & two-proportion z-test), SpamAssassin/RFC-5322 linting, RFM/tag
 * audience cohorting, and form friction analysis — zero AI tokens, zero new deps.
 */

// ---------------------------------------------------------------------------
// 1. Statistical Primitives (Wilson Score CI & Two-Proportion Z-Test)
// ---------------------------------------------------------------------------

/** Abramowitz & Stegun 7.1.26 complementary error function approximation (max error 1.5e-7). */
function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? ans : 2 - ans;
}

export interface WilsonInterval {
  rate: number;
  lower: number;
  upper: number;
}

/**
 * Wilson Score interval for binomial proportions (default z = 1.96 => 95% CI).
 * Accurate even at small sample sizes where normal Wald intervals break down.
 */
export function wilsonConfidenceInterval(successes: number, trials: number, z = 1.959964): WilsonInterval {
  if (trials <= 0) return { rate: 0, lower: 0, upper: 0 };
  const s = Math.max(0, Math.min(trials, successes));
  const p = s / trials;
  const z2 = z * z;
  const denom = 1 + z2 / trials;
  const center = (p + z2 / (2 * trials)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * trials)) / trials)) / denom;
  return {
    rate: Number((p * 100).toFixed(2)),
    lower: Number((Math.max(0, center - margin) * 100).toFixed(2)),
    upper: Number((Math.min(1, center + margin) * 100).toFixed(2)),
  };
}

export interface AbTestResult {
  rateA: number;
  rateB: number;
  liftPercent: number;
  zScore: number;
  pValue: number;
  statisticallySignificant: boolean;
  winner: 'A' | 'B' | 'INCONCLUSIVE';
}

/**
 * Two-proportion pooled z-test (two-sided, alpha = 0.05) for A/B campaign comparison.
 */
export function twoProportionZTest(
  successA: number,
  trialsA: number,
  successB: number,
  trialsB: number,
  alpha = 0.05,
): AbTestResult {
  if (trialsA <= 0 || trialsB <= 0) {
    return { rateA: 0, rateB: 0, liftPercent: 0, zScore: 0, pValue: 1, statisticallySignificant: false, winner: 'INCONCLUSIVE' };
  }
  const pA = Math.max(0, Math.min(1, successA / trialsA));
  const pB = Math.max(0, Math.min(1, successB / trialsB));
  const pooled = (successA + successB) / (trialsA + trialsB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / trialsA + 1 / trialsB));
  const zScore = se > 0 ? (pB - pA) / se : 0;
  const pValue = se > 0 ? Math.min(1, Math.max(0, erfcApprox(Math.abs(zScore) / Math.SQRT2))) : 1;
  const statisticallySignificant = pValue < alpha;
  const liftPercent = pA > 0 ? ((pB - pA) / pA) * 100 : pB > 0 ? 100 : 0;
  const winner: 'A' | 'B' | 'INCONCLUSIVE' = !statisticallySignificant ? 'INCONCLUSIVE' : pB > pA ? 'B' : 'A';

  return {
    rateA: Number((pA * 100).toFixed(2)),
    rateB: Number((pB * 100).toFixed(2)),
    liftPercent: Number(liftPercent.toFixed(2)),
    zScore: Number(zScore.toFixed(4)),
    pValue: Number(pValue.toFixed(5)),
    statisticallySignificant,
    winner,
  };
}

// ---------------------------------------------------------------------------
// 2. Deterministic Campaign Performance Analyzer (0 AI tokens)
// ---------------------------------------------------------------------------

export interface CampaignMetricSample {
  id: string;
  name: string;
  subject: string;
  sentAt?: Date | string | null;
  totalRecipients: number;
  sentCount: number;
  openCount: number;
  clickCount: number;
}

export function analyzeCampaignPerformanceDeterministic(campaigns: CampaignMetricSample[]) {
  if (campaigns.length === 0) {
    return {
      computedDeterministically: true,
      summary: 'No sent email campaigns yet. Send your first campaign to unlock open-rate, click-rate, and statistical trend analysis.',
      overallMetrics: {
        averageOpenRate: 0,
        averageClickRate: 0,
        openRateConfidence95: wilsonConfidenceInterval(0, 0),
        clickRateConfidence95: wilsonConfidenceInterval(0, 0),
        totalCampaignsSent: 0,
        totalRecipients: 0,
        bestPerformingCampaign: null as string | null,
        worstPerformingCampaign: null as string | null,
      },
      trends: [] as Array<{ trend: string; direction: 'up' | 'down' | 'stable'; impact: 'high' | 'medium' | 'low' }>,
      recommendations: [
        {
          title: 'Launch your welcome or announcement campaign',
          description: 'Segment active contacts and send a concise 1-CTA campaign under 50-character subject line to establish your baseline.',
          expectedImpact: 'Establishes baseline open & click rates for automated optimization',
          priority: 'high' as const,
        },
      ],
      performanceScore: 0,
      performanceLabel: 'no_data',
    };
  }

  let totalSent = 0;
  let totalRecipients = 0;
  let totalOpens = 0;
  let totalClicks = 0;

  const scored = campaigns.map((c) => {
    const sent = Math.max(0, c.sentCount || 0);
    const opens = Math.max(0, c.openCount || 0);
    const clicks = Math.max(0, c.clickCount || 0);
    totalSent += sent;
    totalRecipients += Math.max(sent, c.totalRecipients || 0);
    totalOpens += opens;
    totalClicks += clicks;
    const openRate = sent > 0 ? (opens / sent) * 100 : 0;
    const clickRate = sent > 0 ? (clicks / sent) * 100 : 0;
    return { ...c, openRate, clickRate, composite: openRate * 0.6 + clickRate * 4.0 };
  });

  const avgOpenRate = totalSent > 0 ? Number(((totalOpens / totalSent) * 100).toFixed(2)) : 0;
  const avgClickRate = totalSent > 0 ? Number(((totalClicks / totalSent) * 100).toFixed(2)) : 0;
  const openCi = wilsonConfidenceInterval(totalOpens, totalSent);
  const clickCi = wilsonConfidenceInterval(totalClicks, totalSent);

  const byBest = [...scored].sort((a, b) => b.composite - a.composite);
  const best = byBest[0];
  const worst = byBest[byBest.length - 1];

  // Compare recent half vs older half (campaigns are sorted desc by sentAt)
  const trends: Array<{ trend: string; direction: 'up' | 'down' | 'stable'; impact: 'high' | 'medium' | 'low' }> = [];
  if (scored.length >= 4) {
    const mid = Math.floor(scored.length / 2);
    const recent = scored.slice(0, mid);
    const prior = scored.slice(mid);
    const rSent = recent.reduce((s, c) => s + (c.sentCount || 0), 0);
    const rOpens = recent.reduce((s, c) => s + (c.openCount || 0), 0);
    const pSent = prior.reduce((s, c) => s + (c.sentCount || 0), 0);
    const pOpens = prior.reduce((s, c) => s + (c.openCount || 0), 0);
    const test = twoProportionZTest(pOpens, pSent, rOpens, rSent);
    const direction: 'up' | 'down' | 'stable' =
      Math.abs(test.rateB - test.rateA) < 1.5 ? 'stable' : test.rateB > test.rateA ? 'up' : 'down';
    trends.push({
      trend: `Recent open rate is ${test.rateB}% vs prior ${test.rateA}% (${test.statisticallySignificant ? `p=${test.pValue}, significant` : 'not yet statistically significant'})`,
      direction,
      impact: test.statisticallySignificant ? 'high' : 'medium',
    });
  }

  const recommendations: Array<{
    title: string;
    description: string;
    expectedImpact: string;
    priority: 'high' | 'medium' | 'low';
  }> = [];

  if (avgOpenRate < 20) {
    recommendations.push({
      title: 'Tighten subject lines under 50 characters & verify SPF/DMARC',
      description: `Average open rate (${avgOpenRate}%) is below the 20% healthy benchmark. Shorten subjects for mobile preview and avoid promotional spam triggers.`,
      expectedImpact: '+4% to +10% open rate lift',
      priority: 'high',
    });
  }
  if (avgClickRate < 2.5) {
    recommendations.push({
      title: 'Focus each email on one clear call-to-action',
      description: `Average click rate (${avgClickRate}%) is below 2.5%. Place one primary CTA button above the fold with UTM tracking.`,
      expectedImpact: '+1.5% to +3% click-through lift',
      priority: 'high',
    });
  }
  if (best && worst && scored.length >= 2 && best.id !== worst.id) {
    recommendations.push({
      title: `Replicate patterns from top performer "${best.name}"`,
      description: `"${best.name}" reached ${best.openRate.toFixed(1)}% open / ${best.clickRate.toFixed(1)}% click vs "${worst.name}" at ${worst.openRate.toFixed(1)}% open.`,
      expectedImpact: 'Raises bottom-quartile campaigns toward workspace average',
      priority: 'medium',
    });
  }

  // Deterministic 0–100 benchmark score (open rate up to 55 pts, click rate up to 45 pts)
  const openScore = Math.min(55, (avgOpenRate / 35) * 55);
  const clickScore = Math.min(45, (avgClickRate / 6) * 45);
  const performanceScore = Math.round(Math.min(100, openScore + clickScore));
  const performanceLabel =
    performanceScore >= 80 ? 'excellent' : performanceScore >= 60 ? 'good' : performanceScore >= 40 ? 'fair' : 'needs_attention';

  return {
    computedDeterministically: true,
    summary: `Analyzed ${campaigns.length} sent campaign(s) across ${totalSent} delivered emails: ${avgOpenRate}% open rate (95% CI ${openCi.lower}%–${openCi.upper}%) and ${avgClickRate}% click rate (95% CI ${clickCi.lower}%–${clickCi.upper}%).`,
    overallMetrics: {
      averageOpenRate: avgOpenRate,
      averageClickRate: avgClickRate,
      openRateConfidence95: openCi,
      clickRateConfidence95: clickCi,
      totalCampaignsSent: campaigns.length,
      totalRecipients,
      bestPerformingCampaign: best?.name ?? null,
      worstPerformingCampaign: worst?.name ?? null,
    },
    trends,
    recommendations,
    performanceScore,
    performanceLabel,
  };
}

// ---------------------------------------------------------------------------
// 3. Deterministic Audience Segment Advisor (0 AI tokens)
// ---------------------------------------------------------------------------

export interface ContactCohortSample {
  id: string;
  email?: string | null;
  status?: string | null;
  tags?: string[] | null;
  source?: string | null;
  createdAt?: Date | string | null;
}

export function recommendAudienceSegmentsDeterministic(contacts: ContactCohortSample[]) {
  const total = contacts.length;
  const emailable = contacts.filter((c) => Boolean(c.email && c.email.trim()));
  const now = Date.now();
  const thirtyDaysMs = 30 * 86_400_000;

  const byStatus = new Map<string, number>();
  const byTag = new Map<string, number>();
  let untagged = 0;
  let recent30d = 0;
  let older90d = 0;

  for (const c of emailable) {
    const st = (c.status || 'LEAD').toUpperCase();
    byStatus.set(st, (byStatus.get(st) || 0) + 1);
    const tags = Array.isArray(c.tags) ? c.tags.filter(Boolean) : [];
    if (tags.length === 0) untagged += 1;
    for (const t of tags) byTag.set(t, (byTag.get(t) || 0) + 1);
    if (c.createdAt) {
      const age = now - new Date(c.createdAt).getTime();
      if (age <= thirtyDaysMs) recent30d += 1;
      else if (age >= 3 * thirtyDaysMs) older90d += 1;
    }
  }

  const suggestedSegments: Array<{
    name: string;
    description: string;
    filter: { tags: string[]; status: string | null; source: string | null };
    estimatedSize: number;
    campaignIdeas: string[];
    expectedEngagement: 'high' | 'medium' | 'low';
    reasoning: string;
  }> = [];

  if (recent30d > 0) {
    suggestedSegments.push({
      name: 'New Contacts (Last 30 Days)',
      description: 'Recently acquired emailable contacts ready for onboarding and first-offer conversion.',
      filter: { tags: [], status: 'LEAD', source: null },
      estimatedSize: recent30d,
      campaignIdeas: ['3-step welcome sequence', 'Introductory booking or first-order incentive'],
      expectedEngagement: 'high',
      reasoning: 'Fresh contacts show the highest open and click rates during their first 30 days.',
    });
  }

  const topStatuses = [...byStatus.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  for (const [status, count] of topStatuses) {
    suggestedSegments.push({
      name: `${status.charAt(0) + status.slice(1).toLowerCase()} Audience`,
      description: `Emailable contacts currently in ${status} lifecycle stage.`,
      filter: { tags: [], status, source: null },
      estimatedSize: count,
      campaignIdeas:
        status === 'CUSTOMER' || status === 'CLIENT'
          ? ['VIP loyalty perk', 'Referral reward campaign', 'Repeat booking reminder']
          : ['Social proof case study', 'Direct booking call-to-action'],
      expectedEngagement: status === 'CUSTOMER' || status === 'CLIENT' ? 'high' : 'medium',
      reasoning: `Represents ${emailable.length > 0 ? Math.round((count / emailable.length) * 100) : 0}% of your reachable email list.`,
    });
  }

  const topTag = [...byTag.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topTag && topTag[1] >= 2) {
    suggestedSegments.push({
      name: `Tagged: ${topTag[0]}`,
      description: `Interest-based cohort carrying tag "${topTag[0]}".`,
      filter: { tags: [topTag[0]], status: null, source: null },
      estimatedSize: topTag[1],
      campaignIdeas: [`Targeted offer for ${topTag[0]}`, 'Relevant educational tips'],
      expectedEngagement: 'high',
      reasoning: 'Tag-segmented campaigns consistently outperform unsegmented blasts.',
    });
  }

  if (older90d > 0) {
    suggestedSegments.push({
      name: 'Win-Back Cohort (90+ Days)',
      description: 'Contacts added more than 90 days ago suitable for re-engagement.',
      filter: { tags: [], status: null, source: null },
      estimatedSize: older90d,
      campaignIdeas: ['"We miss you" check-in', 'Limited-time returning customer perk'],
      expectedEngagement: 'medium',
      reasoning: 'Re-engaging dormant contacts recovers revenue at zero acquisition cost.',
    });
  }

  const audienceInsights: Array<{ insight: string; action: string; priority: 'high' | 'medium' | 'low' }> = [];
  const missingEmail = total - emailable.length;
  if (missingEmail > 0) {
    audienceInsights.push({
      insight: `${missingEmail} of ${total} contacts (${Math.round((missingEmail / Math.max(1, total)) * 100)}%) have no email address.`,
      action: 'Collect email addresses via your booking form or embedded lead capture widget.',
      priority: 'high',
    });
  }
  if (emailable.length > 0 && untagged / emailable.length > 0.3) {
    audienceInsights.push({
      insight: `${Math.round((untagged / emailable.length) * 100)}% of emailable contacts have no tags.`,
      action: 'Auto-tag leads by form or service booked to sharpen campaign targeting.',
      priority: 'medium',
    });
  }

  return {
    computedDeterministically: true,
    summary: `Analyzed ${total} contacts (${emailable.length} reachable by email) across ${byStatus.size} lifecycle stages and ${byTag.size} distinct tags.`,
    suggestedSegments,
    audienceInsights,
    recommendations: [
      {
        title: 'Prioritize lifecycle-matched messaging',
        description: 'Send onboarding value to new leads and loyalty/referral offers to active customers instead of one generic broadcast.',
        expectedImpact: '+15% to +30% higher engagement vs unsegmented sends',
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 4. Deterministic Subject-Line & Spam-Risk Linter (0 AI tokens)
// ---------------------------------------------------------------------------

const SPAM_TRIGGER_WORDS = [
  'free!!!',
  'act now',
  'guaranteed',
  '100% free',
  'buy now',
  'urgent!!!',
  'winner',
  'cash bonus',
  'click here',
  'no obligation',
  'risk-free',
  'limited time only',
  'make money fast',
  'earn extra cash',
];

export interface SubjectLintResult {
  subject: string;
  charCount: number;
  wordCount: number;
  score: number;
  spamRisk: 'low' | 'medium' | 'high';
  spamTriggersFound: string[];
  issues: string[];
  strengths: string[];
}

export function lintEmailSubjectLine(subject: string): SubjectLintResult {
  const clean = (subject || '').trim();
  const charCount = clean.length;
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const issues: string[] = [];
  const strengths: string[] = [];
  let score = 100;

  if (charCount === 0) {
    return {
      subject: clean,
      charCount: 0,
      wordCount: 0,
      score: 0,
      spamRisk: 'high',
      spamTriggersFound: [],
      issues: ['Subject line is empty.'],
      strengths: [],
    };
  }

  if (charCount > 60) {
    score -= Math.min(25, Math.ceil((charCount - 60) * 0.8));
    issues.push(`Too long (${charCount} chars): mobile inboxes truncate after ~45–50 characters.`);
  } else if (charCount < 15) {
    score -= 12;
    issues.push(`Very short (${charCount} chars): add concrete benefit or context.`);
  } else if (charCount >= 25 && charCount <= 50) {
    strengths.push(`Optimal mobile length (${charCount} chars).`);
  }

  const letters = clean.replace(/[^a-zA-Z]/g, '');
  const upperLetters = clean.replace(/[^A-Z]/g, '');
  const capsRatio = letters.length > 0 ? upperLetters.length / letters.length : 0;
  if (letters.length >= 6 && capsRatio > 0.4) {
    score -= 22;
    issues.push('Excessive ALL-CAPS triggers spam filters.');
  }

  const exclamations = (clean.match(/!/g) || []).length;
  if (exclamations >= 2) {
    score -= 15;
    issues.push(`Multiple exclamation marks (${exclamations}) raise spam score.`);
  }

  const lower = clean.toLowerCase();
  const spamTriggersFound = SPAM_TRIGGER_WORDS.filter((w) => lower.includes(w));
  if (spamTriggersFound.length > 0) {
    score -= Math.min(35, spamTriggersFound.length * 15);
    issues.push(`Spam-trigger phrase(s) detected: ${spamTriggersFound.join(', ')}.`);
  } else {
    strengths.push('Clean of common spam-trigger phrases.');
  }

  if (/\d/.test(clean)) {
    strengths.push('Includes specific number/metric for scannability.');
  }
  if (/\{\{\s*\w+\s*\}\}/.test(clean)) {
    strengths.push('Uses personalization token.');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const spamRisk: 'low' | 'medium' | 'high' =
    spamTriggersFound.length >= 2 || capsRatio > 0.5 || score < 55
      ? 'high'
      : spamTriggersFound.length === 1 || exclamations >= 2 || score < 78
        ? 'medium'
        : 'low';

  return {
    subject: clean,
    charCount,
    wordCount,
    score,
    spamRisk,
    spamTriggersFound,
    issues,
    strengths,
  };
}

export function optimizeSubjectLinesDeterministic(
  rawTopicOrSubject: string,
  historical: Array<{ subject: string; openCount: number; sentCount: number }>,
) {
  const lint = lintEmailSubjectLine(rawTopicOrSubject);
  const coreTopic = rawTopicOrSubject
    .trim()
    .replace(/[!]+/g, '')
    .replace(/^(optimize|improve|subject line for|write subject for)\s*:?\s*/i, '')
    .trim()
    .slice(0, 42) || 'your next update';

  const baseOpenRates = historical
    .filter((h) => h.sentCount > 0)
    .map((h) => (h.openCount / h.sentCount) * 100);
  const avgHist = baseOpenRates.length > 0
    ? baseOpenRates.reduce((a, b) => a + b, 0) / baseOpenRates.length
    : 22;
  const lowEst = Math.max(12, Math.round(avgHist));
  const highEst = Math.min(55, Math.round(avgHist + 8));
  const estBand = `${lowEst}-${highEst}%`;

  const candidates = [
    {
      subject: `Quick update: ${coreTopic}`.slice(0, 50),
      previewText: `See what is new and book or reply in one click.`,
      strategy: 'benefit',
      reasoning: 'Direct, scannable opening under 50 characters avoids mobile truncation.',
    },
    {
      subject: `{{firstName}}, ${coreTopic}`.slice(0, 50),
      previewText: `Prepared specifically for you — takes 60 seconds to review.`,
      strategy: 'personalization',
      reasoning: 'First-name personalization reliably lifts inbox open rates without spam flags.',
    },
    {
      subject: `Ready for ${coreTopic}?`.slice(0, 50),
      previewText: `Reserve your spot or claim your offer before slots fill up.`,
      strategy: 'question',
      reasoning: 'Short question phrasing invites curiosity while maintaining clean deliverability.',
    },
    {
      subject: `3 ways ${coreTopic} saves you time`.slice(0, 50),
      previewText: `Concrete highlights inside — zero fluff.`,
      strategy: 'curiosity',
      reasoning: 'Specific numeric promise boosts visual contrast in crowded inboxes.',
    },
  ].map((c) => {
    const scored = lintEmailSubjectLine(c.subject);
    return {
      ...c,
      predictedOpenRate: estBand,
      characterCount: scored.charCount,
      deliverabilityScore: scored.score,
      spamRisk: scored.spamRisk,
    };
  });

  return {
    computedDeterministically: true,
    originalAnalysis: `Score ${lint.score}/100 (${lint.charCount} chars, spam risk: ${lint.spamRisk}). ${
      lint.issues.length > 0 ? lint.issues.join(' ') : 'No deliverability blockers detected.'
    }`,
    lint,
    variations: candidates,
    bestPractices: [
      'Keep subject lines between 25 and 50 characters for mobile preview.',
      'Avoid ALL-CAPS words, stacked exclamation marks, and spam-trigger phrases.',
      'Pair subject lines with a complementary 40–90 character preview text.',
      'Use {{firstName}} personalization when first names are populated in CRM.',
    ],
    avoidList: lint.spamTriggersFound.length > 0 ? lint.spamTriggersFound : ['ALL CAPS', '!!!', 'FREE!!!', 'ACT NOW'],
  };
}

// ---------------------------------------------------------------------------
// 5. Deterministic Lead-Form Friction & Conversion Analyzer (0 AI tokens)
// ---------------------------------------------------------------------------

export interface LeadFormSample {
  id: string;
  name: string;
  isActive: boolean;
  fields: Array<{ name?: string; label?: string; type?: string; required?: boolean }>;
  submissionsCount: number;
}

export function analyzeLeadFormsDeterministic(
  forms: LeadFormSample[],
  submissionsByMonth: Record<string, number>,
) {
  const formAnalysis = forms.map((form) => {
    const fields = Array.isArray(form.fields) ? form.fields : [];
    const fieldCount = fields.length;
    const requiredCount = fields.filter((f) => f.required !== false).length;
    const hasEmail = fields.some((f) => (f.type || '').toLowerCase() === 'email' || /email/i.test(f.name || f.label || ''));
    const hasPhoneRequired = fields.some(
      (f) => ((f.type || '').toLowerCase() === 'tel' || /phone/i.test(f.name || f.label || '')) && f.required === true,
    );

    const issues: Array<{ issue: string; severity: 'high' | 'medium' | 'low'; suggestion: string }> = [];
    const fieldRecommendations: Array<{ action: 'remove' | 'add' | 'modify' | 'reorder'; field: string; reason: string }> = [];
    let score = 95;

    if (!form.isActive) {
      score -= 35;
      issues.push({ issue: 'Form is inactive', severity: 'high', suggestion: 'Activate the form before embedding it on your website.' });
    }
    if (!hasEmail) {
      score -= 20;
      issues.push({ issue: 'No email field detected', severity: 'high', suggestion: 'Add a required email field so leads can enter follow-up sequences.' });
      fieldRecommendations.push({ action: 'add', field: 'Email', reason: 'Required to automate confirmations and marketing follow-ups.' });
    }
    if (fieldCount > 5) {
      const penalty = Math.min(30, (fieldCount - 5) * 6);
      score -= penalty;
      issues.push({
        issue: `High form friction (${fieldCount} fields)`,
        severity: fieldCount > 7 ? 'high' : 'medium',
        suggestion: 'Trim to 3–5 essential fields; every extra field drops mobile completion rate.',
      });
    }
    if (hasPhoneRequired) {
      score -= 10;
      issues.push({
        issue: 'Phone number is marked required',
        severity: 'medium',
        suggestion: 'Make phone optional unless immediate callback is mandatory.',
      });
      fieldRecommendations.push({ action: 'modify', field: 'Phone', reason: 'Making phone optional reduces abandonment by ~10–15%.' });
    }
    if (requiredCount > 4) {
      score -= 10;
      issues.push({
        issue: `${requiredCount} required fields`,
        severity: 'medium',
        suggestion: 'Keep required fields to Name + Email and make secondary context optional.',
      });
    }

    return {
      formId: form.id,
      formName: form.name,
      currentSubmissions: form.submissionsCount,
      conversionScore: Math.max(0, Math.min(100, Math.round(score))),
      issues,
      fieldRecommendations,
    };
  });

  const months = Object.keys(submissionsByMonth).sort();
  const counts = months.map((m) => submissionsByMonth[m]);
  const monthlyAverage = counts.length > 0 ? Number((counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1)) : 0;
  let bestMonth = '';
  let bestCount = -1;
  for (const m of months) {
    if (submissionsByMonth[m] > bestCount) {
      bestCount = submissionsByMonth[m];
      bestMonth = m;
    }
  }
  const direction: 'up' | 'down' | 'stable' =
    counts.length < 2
      ? 'stable'
      : counts[counts.length - 1] > counts[counts.length - 2] * 1.1
        ? 'up'
        : counts[counts.length - 1] < counts[counts.length - 2] * 0.9
          ? 'down'
          : 'stable';

  return {
    computedDeterministically: true,
    summary:
      forms.length === 0
        ? 'No lead capture forms configured yet. Create a 3–4 field form and embed /widgets/form/<id> on your website.'
        : `Audited ${forms.length} lead form(s) with average monthly velocity of ${monthlyAverage} submissions (${direction}).`,
    formAnalysis,
    generalRecommendations: [
      {
        title: 'Embed your highest-scoring form above the fold',
        description: 'Use the frameable /widgets/form/<id> embed on your landing page and link it in your social bio.',
        expectedImpact: '+15% to +25% lead capture volume',
        priority: 'high' as const,
      },
    ],
    submissionTrends: {
      direction,
      monthlyAverage,
      bestMonth,
      insight: bestMonth
        ? `Peak volume occurred in ${bestMonth} with ${bestCount} submissions.`
        : 'No historical submission volume recorded yet.',
    },
  };
}
