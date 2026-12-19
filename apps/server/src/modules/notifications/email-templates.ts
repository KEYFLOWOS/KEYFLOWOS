/**
 * Transactional Email Templates Barrel (DM-06).
 *
 * Decomposed from a 1,149-line monolith into 5 bounded-context modules
 * (Parnas 1972; Evans 2003; Feathers 2004).
 */
export type { TemplateContext } from './templates/layout';
export * from './templates/booking.templates';
export * from './templates/billing-and-quotes.templates';
export * from './templates/commerce-and-orders.templates';
export * from './templates/account-and-alerts.templates';
