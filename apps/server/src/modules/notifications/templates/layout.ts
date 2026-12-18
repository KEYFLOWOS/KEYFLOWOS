export interface TemplateContext {
  businessName: string;
  businessEmail?: string;
  businessPhone?: string;
  businessAddress?: string;
  primaryColor?: string;
  secondaryColor?: string;
  customerName: string;
  [key: string]: any;
}

export function baseLayout(ctx: TemplateContext, title: string, body: string): string {
  const primary = ctx.primaryColor || '#F97316';
  const secondary = ctx.secondaryColor || '#14B8A6';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#111113;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#111113;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#1a1a1e;border-radius:12px;overflow:hidden;">
<tr><td style="background:linear-gradient(135deg,${primary},${secondary});padding:24px 32px;">
<h1 style="margin:0;color:#ffffff;font-size:18px;font-weight:600;">${ctx.businessName}</h1>
</td></tr>
<tr><td style="padding:32px;">
${body}
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #2a2a2e;">
<p style="margin:0;color:#71717a;font-size:12px;line-height:1.5;">
${ctx.businessName}${ctx.businessAddress ? ` &middot; ${ctx.businessAddress}` : ''}${ctx.businessPhone ? ` &middot; ${ctx.businessPhone}` : ''}
</p>
<p style="margin:4px 0 0;color:#52525b;font-size:11px;">This is an automated message. Please do not reply directly to this email.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function heading(text: string): string {
  return `<h2 style="margin:0 0 16px;color:#fafafa;font-size:16px;font-weight:600;">${text}</h2>`;
}

export function paragraph(text: string): string {
  return `<p style="margin:0 0 12px;color:#d4d4d8;font-size:14px;line-height:1.6;">${text}</p>`;
}

export function detailRow(label: string, value: string): string {
  return `<tr>
<td style="padding:8px 12px;color:#a1a1aa;font-size:13px;border-bottom:1px solid #27272a;">${label}</td>
<td style="padding:8px 12px;color:#fafafa;font-size:13px;font-weight:500;text-align:right;border-bottom:1px solid #27272a;">${value}</td>
</tr>`;
}

export function detailTable(rows: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background-color:#27272a;border-radius:8px;overflow:hidden;">
${rows}
</table>`;
}

export function ctaButton(text: string, url: string, color?: string): string {
  const bg = color || '#F97316';
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;">
<tr><td style="background-color:${bg};border-radius:8px;padding:12px 24px;">
<a href="${url}" target="_blank" style="color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;display:inline-block;">${text}</a>
</td></tr>
</table>`;
}

export function referralCta(referUrl: string, businessName: string, primaryColor?: string): string {
  const accent = primaryColor || '#F97316';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;background-color:#0f172a;border:1px solid #1e293b;border-radius:12px;">
<tr><td style="padding:20px 20px 8px;">
<p style="margin:0 0 6px;color:#fafafa;font-size:15px;font-weight:600;">&#127873; Love ${escapeHtml(businessName)}? Refer a friend.</p>
<p style="margin:0 0 8px;color:#a1a1aa;font-size:13px;line-height:1.55;">Share your personal referral link &mdash; we&rsquo;ve already filled in your details, so it only takes a tap.</p>
</td></tr>
<tr><td style="padding:0 20px 18px;">
<table role="presentation" cellpadding="0" cellspacing="0">
<tr><td style="background-color:${accent};border-radius:8px;padding:10px 20px;">
<a href="${referUrl}" target="_blank" style="color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;display:inline-block;">Get my referral link</a>
</td></tr>
</table>
</td></tr>
</table>`;
}

export function formatDate(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleDateString('en-TT', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatTime(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleTimeString('en-TT', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatCurrency(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function googleMapsUrl(opts: {
  text?: string | null;
  placeId?: string | null;
  latLng?: { lat: number; lng: number } | null;
}): string {
  const params = new URLSearchParams({ api: '1' });
  if (opts.latLng && Number.isFinite(opts.latLng.lat) && Number.isFinite(opts.latLng.lng)) {
    params.set('query', `${opts.latLng.lat},${opts.latLng.lng}`);
  } else if (opts.text && opts.text.trim()) {
    params.set('query', opts.text.trim());
  } else if (opts.placeId) {
    params.set('query', opts.placeId);
  }
  if (opts.placeId) params.set('query_place_id', opts.placeId);
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

export function locationLine(opts: {
  text?: string | null;
  placeId?: string | null;
  latLng?: { lat: number; lng: number } | null;
  label?: string;
}): string {
  const text = opts.text?.trim();
  const hasCoords = opts.latLng && Number.isFinite(opts.latLng.lat) && Number.isFinite(opts.latLng.lng);
  if (!text && !opts.placeId && !hasCoords) return '';
  const display = text || (hasCoords ? `${opts.latLng!.lat.toFixed(5)}, ${opts.latLng!.lng.toFixed(5)}` : 'View location');
  const url = googleMapsUrl({ text, placeId: opts.placeId, latLng: opts.latLng });
  const label = opts.label ?? 'Location';
  return paragraph(
    `&#128205; <strong>${escapeHtml(label)}:</strong> ${escapeHtml(display)} &middot; <a href="${url}" target="_blank" style="color:#fafafa;text-decoration:underline;">Open in Google Maps</a>`,
  );
}

export function keyflowSignature(opts: {
  documentId: string;
  version: number;
  riskTier: string;
  generatedAt: string;
}): string {
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;">
<tr><td style="padding:0;">
  <div style="height:3px;background:linear-gradient(90deg,#F97316,#14B8A6);border-radius:2px;"></div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
  <tr>
    <td style="vertical-align:middle;">
      <span style="font-size:13px;font-weight:700;color:#F97316;">&#9670;</span>
      <span style="font-size:13px;font-weight:600;color:#fafafa;margin-left:4px;">Prepared with KEYFLOWOS</span>
    </td>
  </tr>
  <tr>
    <td style="padding-top:4px;">
      <span style="font-size:11px;color:#71717a;">
        Doc ${opts.documentId.slice(-8).toUpperCase()}
        &middot; v${opts.version}
        &middot; Generated ${opts.generatedAt}
        &middot; Risk: ${opts.riskTier}
        &middot; Status: DRAFT
      </span>
    </td>
  </tr>
  <tr>
    <td style="padding-top:2px;">
      <span style="font-size:10px;color:#52525b;">AI-Assisted &middot; Review before use</span>
    </td>
  </tr>
  </table>
</td></tr>
</table>`;
}
