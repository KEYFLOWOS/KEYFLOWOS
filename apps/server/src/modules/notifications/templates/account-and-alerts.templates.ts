import {
  type TemplateContext,
  baseLayout,
  heading,
  paragraph,
  detailRow,
  detailTable,
  ctaButton,
  escapeHtml,
  keyflowSignature,
} from './layout';

export function documentGeneratedTemplate(ctx: TemplateContext & {
  documentTitle: string;
  documentTypeName: string;
  categoryName: string;
  riskTier: string;
  documentId: string;
  version: number;
  sections: Array<{ name: string; content: string }>;
  documentUrl: string;
}): { subject: string; html: string } {
  const subject = `Your ${ctx.documentTypeName} is ready — ${ctx.businessName}`.replace(/[\r\n]+/g, ' ').trim();

  const sectionBlocks = ctx.sections.map((s) => {
    const truncated = s.content.length > 600 ? s.content.slice(0, 600) + '...' : s.content;
    return `<div style="margin-bottom:16px;">
      <h3 style="margin:0 0 6px;color:#fafafa;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">${escapeHtml(s.name)}</h3>
      <div style="color:#d4d4d8;font-size:13px;line-height:1.7;white-space:pre-wrap;">${escapeHtml(truncated)}</div>
    </div>`;
  }).join('');

  const riskColors: Record<string, string> = {
    RED: '#ef4444',
    YELLOW: '#f59e0b',
    GREEN: '#22c55e',
  };
  const riskColor = riskColors[ctx.riskTier] || riskColors.GREEN;
  const safeDocumentUrl = /^https?:\/\//i.test(ctx.documentUrl.trim()) ? escapeHtml(ctx.documentUrl.trim()) : '#';

  const now = new Date();
  const generatedAt = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

  const body = [
    heading(escapeHtml(ctx.documentTitle)),
    paragraph(`Hi ${escapeHtml(ctx.customerName)},`),
    paragraph(`Your <strong>${escapeHtml(ctx.documentTypeName)}</strong> has been generated and is ready for review.`),
    detailTable([
      detailRow('Document', escapeHtml(ctx.documentTitle)),
      detailRow('Category', escapeHtml(ctx.categoryName)),
      detailRow('Risk Tier', `<span style="color:${riskColor};font-weight:600;">${escapeHtml(ctx.riskTier)}</span>`),
      detailRow('Version', `v${escapeHtml(String(ctx.version))}`),
    ].join('')),
    `<div style="margin:20px 0;padding:20px;background-color:#111113;border-radius:10px;border:1px solid #27272a;">`,
    `<h3 style="margin:0 0 12px;color:#a1a1aa;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px;">Document Preview</h3>`,
    sectionBlocks,
    `</div>`,
    ctaButton('View & Edit in KEYFLOWOS', safeDocumentUrl),
    ctx.riskTier === 'RED'
      ? paragraph(`<span style="color:${riskColor};">&#9888; This is a high-risk document. Please review carefully before use.</span>`)
      : '',
    keyflowSignature({
      documentId: escapeHtml(ctx.documentId),
      version: ctx.version,
      riskTier: escapeHtml(ctx.riskTier),
      generatedAt,
    }),
  ].join('');

  return {
    subject,
    html: baseLayout(
      {
        ...ctx,
        businessName: escapeHtml(ctx.businessName),
        businessAddress: ctx.businessAddress ? escapeHtml(ctx.businessAddress) : undefined,
        businessPhone: ctx.businessPhone ? escapeHtml(ctx.businessPhone) : undefined,
        customerName: escapeHtml(ctx.customerName),
      },
      escapeHtml(subject),
      body,
    ),
  };
}

export interface VerificationEmailContext {
  recipientName?: string;
  recipientEmail: string;
  confirmationUrl: string;
  productName?: string;
  supportEmail?: string;
}

/**
 * System-level signup verification email — branded for Keyflow itself,
 * NOT for any individual tenant business. Used by the new `/identity/signup`
 * flow, sent through `SystemEmailService` (Resend).
 */

export function verificationEmailTemplate(ctx: VerificationEmailContext): {
  subject: string;
  html: string;
  text: string;
} {
  const productName = ctx.productName || "Keyflow";
  const greetingName = ctx.recipientName?.trim() || ctx.recipientEmail;
  const subject = `Confirm your ${productName} email`.replace(/[\r\n]+/g, ' ').trim();
  const support = ctx.supportEmail
    ? `If you did not create a ${productName} account, you can safely ignore this email or contact us at ${ctx.supportEmail}.`
    : `If you did not create a ${productName} account, you can safely ignore this email.`;
  const safeProductName = escapeHtml(productName);
  const safeGreetingName = escapeHtml(greetingName);
  const safeSubject = escapeHtml(subject);
  const safeSupport = escapeHtml(support);
  const safeConfirmUrl = /^https?:\/\//i.test(ctx.confirmationUrl.trim())
    ? escapeHtml(ctx.confirmationUrl.trim())
    : '#';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#0c0a09;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0c0a09;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#1a1a1e;border-radius:16px;overflow:hidden;">
<tr><td style="background:linear-gradient(135deg,#F97316,#14B8A6);padding:28px 32px;">
<h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.01em;">${safeProductName}</h1>
</td></tr>
<tr><td style="padding:32px;">
<h2 style="margin:0 0 16px;color:#fafafa;font-size:18px;font-weight:600;">Confirm your email</h2>
<p style="margin:0 0 12px;color:#d4d4d8;font-size:14px;line-height:1.6;">Hi ${safeGreetingName},</p>
<p style="margin:0 0 20px;color:#d4d4d8;font-size:14px;line-height:1.6;">Welcome to ${safeProductName}. Tap the button below to verify your email address and finish setting up your account.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
<tr><td style="border-radius:10px;background:linear-gradient(135deg,#F97316,#ea580c);">
<a href="${safeConfirmUrl}" style="display:inline-block;padding:14px 28px;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;border-radius:10px;">Verify my email</a>
</td></tr>
</table>
<p style="margin:0 0 12px;color:#a1a1aa;font-size:13px;line-height:1.6;">Or copy and paste this link into your browser:</p>
<p style="margin:0 0 24px;word-break:break-all;"><a href="${safeConfirmUrl}" style="color:#F97316;font-size:13px;text-decoration:underline;">${safeConfirmUrl}</a></p>
<p style="margin:0;color:#71717a;font-size:12px;line-height:1.5;">${safeSupport}</p>
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #2a2a2e;">
<p style="margin:0;color:#52525b;font-size:11px;">This is an automated message from ${safeProductName}. Please do not reply directly to this email.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `Hi ${greetingName},`,
    "",
    `Welcome to ${productName}. Confirm your email to finish setting up your account by visiting:`,
    "",
    ctx.confirmationUrl,
    "",
    support,
  ].join("\n");

  return { subject, html, text };
}


// ─────────────────────────────────────────────────────────────────────────────
// NEW TEMPLATES — Customer notification gaps (Phase 1.5 of 9/10 Experience Upgrade)
// ─────────────────────────────────────────────────────────────────────────────

export function ownerAlertTemplate(ctx: {
  businessName: string;
  primaryColor?: string;
  secondaryColor?: string;
  subject: string;
  headline: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
  ctaLabel?: string;
  ctaUrl?: string;
}): { subject: string; html: string; text: string } {
  const safeHexColor = (value?: string): string | undefined => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed) ? trimmed : undefined;
  };
  const primaryColor = safeHexColor(ctx.primaryColor);
  const secondaryColor = safeHexColor(ctx.secondaryColor);
  const safeSubject = ctx.subject.replace(/[\r\n]+/g, ' ').trim();
  const safeBusinessName = escapeHtml(ctx.businessName);
  const safeHeadline = escapeHtml(ctx.headline);
  const safeSummary = escapeHtml(ctx.summary);
  const safeRows = ctx.details
    .filter((row) => row.value.trim().length > 0)
    .map((row) => detailRow(escapeHtml(row.label), escapeHtml(row.value)))
    .join('');

  const safeCtaUrl =
    ctx.ctaUrl && /^https?:\/\//i.test(ctx.ctaUrl.trim()) ? escapeHtml(ctx.ctaUrl.trim()) : '';

  const body = [
    heading(safeHeadline),
    paragraph(safeSummary),
    safeRows ? detailTable(safeRows) : '',
    ctx.ctaLabel && safeCtaUrl ? ctaButton(escapeHtml(ctx.ctaLabel), safeCtaUrl, primaryColor) : '',
    paragraph('You received this alert by email because push notifications are not active on your device for this business.'),
  ].join('');

  const html = baseLayout(
    {
      businessName: safeBusinessName,
      customerName: safeBusinessName,
      primaryColor,
      secondaryColor,
    },
    escapeHtml(safeSubject),
    body,
  );

  const textLines = [
    `${ctx.businessName} — ${ctx.headline}`,
    '',
    ctx.summary,
    ...ctx.details.filter((r) => r.value.trim().length > 0).map((r) => `${r.label}: ${r.value}`),
    ...(safeCtaUrl ? ['', `Open in Keyflow: ${ctx.ctaUrl!.trim()}`] : []),
  ];

  return { subject: safeSubject, html, text: textLines.join('\n') };
}
