import {
  type TemplateContext,
  baseLayout,
  heading,
  paragraph,
  detailRow,
  detailTable,
  ctaButton,
  formatDate,
  formatTime,
  formatCurrency,
  escapeHtml,
} from './layout';

export function invoiceSentTemplate(ctx: TemplateContext & {
  invoiceNumber: string;
  total: number;
  currency: string;
  dueDate?: Date | string | null;
  invoiceUrl?: string;
  items?: { description: string; quantity: number; unitPrice: number; total: number }[];
}): { subject: string; html: string } {
  const subject = `Invoice ${ctx.invoiceNumber} from ${ctx.businessName}`;
  const itemRows = ctx.items?.map(item =>
    detailRow(
      `${item.description} &times; ${item.quantity}`,
      formatCurrency(item.total, ctx.currency),
    ),
  ).join('') ?? '';
  const body = [
    heading('New Invoice'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`You have a new invoice from ${ctx.businessName}.`),
    detailTable([
      detailRow('Invoice #', ctx.invoiceNumber),
      itemRows,
      detailRow('Total Due', `<strong>${formatCurrency(ctx.total, ctx.currency)}</strong>`),
      ctx.dueDate ? detailRow('Due Date', formatDate(ctx.dueDate)) : '',
    ].join('')),
    ctx.invoiceUrl ? ctaButton('View Invoice', ctx.invoiceUrl) : '',
    paragraph('Thank you for your business.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function paymentReceiptTemplate(ctx: TemplateContext & {
  invoiceNumber: string;
  total: number;
  currency: string;
  paidAt: Date | string;
  invoiceUrl?: string;
}): { subject: string; html: string } {
  const subject = `Payment receipt from ${ctx.businessName}`;
  const body = [
    heading('Payment Received &#10003;'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`We have received your payment. Here is your receipt.`),
    detailTable([
      detailRow('Invoice #', ctx.invoiceNumber),
      detailRow('Amount Paid', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Paid On', formatDate(ctx.paidAt)),
    ].join('')),
    ctx.invoiceUrl ? ctaButton('View Receipt', ctx.invoiceUrl) : '',
    paragraph('Thank you for your payment!'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteViewedOwnerTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  contactDisplayName: string;
  total: number;
  currency: string;
  viewedAt: Date | string;
  quoteUrl?: string;
}): { subject: string; html: string } {
  const subject = `Quote ${ctx.quoteNumber} was viewed by ${ctx.contactDisplayName}`;
  const body = [
    heading('Quote Viewed &#128065;'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Good news — <strong>${escapeHtml(ctx.contactDisplayName)}</strong> just opened the quote you sent.`),
    detailTable([
      detailRow('Quote #', escapeHtml(ctx.quoteNumber)),
      detailRow('Customer', escapeHtml(ctx.contactDisplayName)),
      detailRow('Amount', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Viewed at', `${formatDate(ctx.viewedAt)} ${formatTime(ctx.viewedAt)}`),
    ].join('')),
    ctx.quoteUrl ? ctaButton('Open Quote', ctx.quoteUrl) : '',
    paragraph(`Now is a great time to follow up while it's fresh in their mind.`),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteAcceptedOwnerTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  contactDisplayName: string;
  total: number;
  currency: string;
  acceptedAt: Date | string;
  quoteUrl?: string;
}): { subject: string; html: string } {
  const subject = `Quote ${ctx.quoteNumber} accepted by ${ctx.contactDisplayName}`;
  const body = [
    heading('Quote Accepted &#127881;'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`<strong>${escapeHtml(ctx.contactDisplayName)}</strong> just accepted your quote. Time to deliver!`),
    detailTable([
      detailRow('Quote #', escapeHtml(ctx.quoteNumber)),
      detailRow('Customer', escapeHtml(ctx.contactDisplayName)),
      detailRow('Amount', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Accepted at', `${formatDate(ctx.acceptedAt)} ${formatTime(ctx.acceptedAt)}`),
    ].join('')),
    ctx.quoteUrl ? ctaButton('Open Quote', ctx.quoteUrl) : '',
    paragraph(`You can now convert this quote into an invoice and kick off the work.`),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteRejectedOwnerTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  contactDisplayName: string;
  total: number;
  currency: string;
  rejectedAt: Date | string;
  reason?: string | null;
  quoteUrl?: string;
}): { subject: string; html: string } {
  const subject = `Quote ${ctx.quoteNumber} declined by ${ctx.contactDisplayName}`;
  const body = [
    heading('Quote Declined'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`<strong>${escapeHtml(ctx.contactDisplayName)}</strong> declined the quote you sent.`),
    detailTable([
      detailRow('Quote #', escapeHtml(ctx.quoteNumber)),
      detailRow('Customer', escapeHtml(ctx.contactDisplayName)),
      detailRow('Amount', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Declined at', `${formatDate(ctx.rejectedAt)} ${formatTime(ctx.rejectedAt)}`),
      ctx.reason ? detailRow('Reason', escapeHtml(ctx.reason)) : '',
    ].join('')),
    ctx.quoteUrl ? ctaButton('Open Quote', ctx.quoteUrl) : '',
    paragraph(`Consider following up to understand why and explore another option.`),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteAcceptedCustomerTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  total: number;
  currency: string;
  acceptedAt: Date | string;
  quoteUrl?: string;
}): { subject: string; html: string } {
  const subject = `Thanks for accepting Quote ${ctx.quoteNumber}`;
  const body = [
    heading('Quote Accepted &#10003;'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Thanks for accepting Quote <strong>${escapeHtml(ctx.quoteNumber)}</strong> from ${escapeHtml(ctx.businessName)}. We'll be in touch shortly with next steps.`),
    detailTable([
      detailRow('Quote #', escapeHtml(ctx.quoteNumber)),
      detailRow('Total', `<strong>${formatCurrency(ctx.total, ctx.currency)}</strong>`),
      detailRow('Accepted on', `${formatDate(ctx.acceptedAt)} ${formatTime(ctx.acceptedAt)}`),
    ].join('')),
    ctx.quoteUrl ? ctaButton('View Quote', ctx.quoteUrl) : '',
    paragraph(`If you have any questions, just reply to this email.`),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteRejectedCustomerTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  total: number;
  currency: string;
  rejectedAt: Date | string;
  reason?: string | null;
  quoteUrl?: string;
}): { subject: string; html: string } {
  const subject = `We received your response to Quote ${ctx.quoteNumber}`;
  const body = [
    heading('Quote Response Received'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`We've recorded that you declined Quote <strong>${escapeHtml(ctx.quoteNumber)}</strong> from ${escapeHtml(ctx.businessName)}.`),
    detailTable([
      detailRow('Quote #', escapeHtml(ctx.quoteNumber)),
      detailRow('Total', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Declined on', `${formatDate(ctx.rejectedAt)} ${formatTime(ctx.rejectedAt)}`),
      ctx.reason ? detailRow('Reason', escapeHtml(ctx.reason)) : '',
    ].join('')),
    ctx.quoteUrl ? ctaButton('View Quote', ctx.quoteUrl) : '',
    paragraph(`If this was a mistake or you'd like to revisit, please reply to this email and we'll be happy to help.`),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function invoiceOverdueTemplate(ctx: TemplateContext & {
  invoiceNumber: string;
  total: number;
  currency: string;
  dueDate?: Date | string;
  invoiceUrl?: string;
  daysOverdue: number;
}): { subject: string; html: string } {
  const subject = `Payment reminder — Invoice ${ctx.invoiceNumber} is ${ctx.daysOverdue} day${ctx.daysOverdue > 1 ? 's' : ''} overdue`;
  const body = [
    heading('Payment Reminder'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`This is a friendly reminder that invoice <strong>${ctx.invoiceNumber}</strong> for <strong>${formatCurrency(ctx.total, ctx.currency)}</strong> is now <strong>${ctx.daysOverdue} day${ctx.daysOverdue > 1 ? 's' : ''} overdue</strong>.`),
    ctx.dueDate ? detailTable([
      detailRow('Invoice', ctx.invoiceNumber),
      detailRow('Amount', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Due Date', formatDate(ctx.dueDate)),
      detailRow('Days Overdue', String(ctx.daysOverdue)),
    ].join('')) : '',
    paragraph('Please settle this invoice at your earliest convenience. If you have already paid, please disregard this message.'),
    ctx.invoiceUrl ? ctaButton('Pay Now', ctx.invoiceUrl, '#dc2626') : '',
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function quoteSentTemplate(ctx: TemplateContext & {
  quoteNumber: string;
  total: number;
  currency: string;
  items?: { description: string; quantity: number; unitPrice: number; total: number }[];
  quoteUrl?: string;
  expiryDate?: Date | string | null;
}): { subject: string; html: string } {
  const subject = `Quote ${ctx.quoteNumber} from ${ctx.businessName}`;
  const itemRows = ctx.items?.map(item =>
    detailRow(
      `${item.description} &times; ${item.quantity}`,
      formatCurrency(item.total, ctx.currency),
    ),
  ).join('') ?? '';
  const body = [
    heading('Your Quote is Ready'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Thank you for your interest. Here is the quote you requested from ${ctx.businessName}.`),
    detailTable([
      detailRow('Quote #', ctx.quoteNumber),
      itemRows,
      detailRow('Total', `<strong>${formatCurrency(ctx.total, ctx.currency)}</strong>`),
      ctx.expiryDate ? detailRow('Valid Until', formatDate(ctx.expiryDate)) : '',
    ].join('')),
    ctx.quoteUrl ? ctaButton('View & Accept Quote', ctx.quoteUrl) : '',
    paragraph('If you have any questions about this quote, just reply to this email.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function paymentFailedTemplate(ctx: TemplateContext & {
  invoiceNumber: string;
  total: number;
  currency: string;
  retryUrl?: string;
  errorMessage?: string;
}): { subject: string; html: string } {
  const subject = `Payment failed for Invoice ${ctx.invoiceNumber}`;
  const body = [
    heading('Payment Could Not Be Processed'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`We were unable to process your payment for Invoice ${ctx.invoiceNumber}.`),
    ctx.errorMessage ? paragraph(`Reason: ${ctx.errorMessage}`) : '',
    detailTable([
      detailRow('Invoice #', ctx.invoiceNumber),
      detailRow('Amount', formatCurrency(ctx.total, ctx.currency)),
    ].join('')),
    paragraph('No worries — this happens sometimes. You can try again using the button below.'),
    ctx.retryUrl ? ctaButton('Retry Payment', ctx.retryUrl, '#ef4444') : '',
    paragraph('If you need help, just reply to this email or contact us directly.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function invoiceDueSoonTemplate(ctx: TemplateContext & {
  invoiceNumber: string;
  total: number;
  currency: string;
  dueDate: Date | string;
  invoiceUrl?: string;
}): { subject: string; html: string } {
  const subject = `Reminder: Invoice ${ctx.invoiceNumber} is due soon`;
  const body = [
    heading('Payment Reminder'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`This is a friendly reminder that Invoice ${ctx.invoiceNumber} from ${ctx.businessName} is due on ${formatDate(ctx.dueDate)}.`),
    detailTable([
      detailRow('Invoice #', ctx.invoiceNumber),
      detailRow('Amount Due', formatCurrency(ctx.total, ctx.currency)),
      detailRow('Due Date', formatDate(ctx.dueDate)),
    ].join('')),
    ctx.invoiceUrl ? ctaButton('Pay Now', ctx.invoiceUrl) : '',
    paragraph('Thank you for your business. If you have already paid, please disregard this reminder.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

/**
 * OWNER-ALERTS-SERVER (V1-65, platform-to-owner fallback email via SystemEmailService).
 * Escapes all dynamic text so untrusted customer names, references, or invoice numbers
 * cannot inject HTML into owner alert emails.
 */
