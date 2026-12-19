import {
  type TemplateContext,
  baseLayout,
  heading,
  paragraph,
  detailRow,
  detailTable,
  ctaButton,
  referralCta,
  formatDate,
  formatTime,
  locationLine,
} from './layout';

export function bookingConfirmedTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
  endTime: Date | string;
  staffName?: string;
  bookingId: string;
  location?: string | null;
  locationPlaceId?: string | null;
  locationLatLng?: { lat: number; lng: number } | null;
  referUrl?: string;
}): { subject: string; html: string } {
  const subject = `Your booking with ${ctx.businessName} is confirmed`;
  const hasBookingLocation = !!(
    (ctx.location && ctx.location.trim()) ||
    ctx.locationPlaceId ||
    (ctx.locationLatLng && Number.isFinite(ctx.locationLatLng.lat) && Number.isFinite(ctx.locationLatLng.lng))
  );
  const body = [
    heading('Booking Confirmed &#10003;'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Your appointment has been confirmed. Here are the details:`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Date', formatDate(ctx.startTime)),
      detailRow('Time', `${formatTime(ctx.startTime)} &ndash; ${formatTime(ctx.endTime)}`),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
      detailRow('Reference', ctx.bookingId.slice(-8).toUpperCase()),
    ].join('')),
    hasBookingLocation
      ? locationLine({
          text: ctx.location,
          placeId: ctx.locationPlaceId,
          latLng: ctx.locationLatLng,
          label: 'Service location',
        })
      : '',
    ctx.businessAddress
      ? locationLine({ text: ctx.businessAddress, label: hasBookingLocation ? 'Business' : 'Location' })
      : '',
    paragraph('We look forward to seeing you!'),
    ctx.referUrl ? referralCta(ctx.referUrl, ctx.businessName, ctx.primaryColor) : '',
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingReminderTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
  endTime: Date | string;
  staffName?: string;
  bookingId: string;
  location?: string | null;
  locationPlaceId?: string | null;
  locationLatLng?: { lat: number; lng: number } | null;
}): { subject: string; html: string } {
  const subject = `Reminder: Your appointment with ${ctx.businessName} is tomorrow`;
  const hasBookingLocation = !!(
    (ctx.location && ctx.location.trim()) ||
    ctx.locationPlaceId ||
    (ctx.locationLatLng && Number.isFinite(ctx.locationLatLng.lat) && Number.isFinite(ctx.locationLatLng.lng))
  );
  const body = [
    heading('Appointment Reminder'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`This is a friendly reminder that your appointment is coming up tomorrow.`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Date', formatDate(ctx.startTime)),
      detailRow('Time', `${formatTime(ctx.startTime)} &ndash; ${formatTime(ctx.endTime)}`),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
    ].join('')),
    hasBookingLocation
      ? locationLine({
          text: ctx.location,
          placeId: ctx.locationPlaceId,
          latLng: ctx.locationLatLng,
          label: 'Service location',
        })
      : '',
    ctx.businessAddress
      ? locationLine({ text: ctx.businessAddress, label: hasBookingLocation ? 'Business' : 'Location' })
      : '',
    paragraph('If you need to reschedule, please contact us as soon as possible.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingRescheduledTemplate(ctx: TemplateContext & {
  serviceName: string;
  newStartTime: Date | string;
  newEndTime: Date | string;
  previousStartTime: Date | string;
  staffName?: string;
  location?: string | null;
  locationPlaceId?: string | null;
  locationLatLng?: { lat: number; lng: number } | null;
}): { subject: string; html: string } {
  const subject = `Your appointment with ${ctx.businessName} has been rescheduled`;
  const hasBookingLocation = !!(
    (ctx.location && ctx.location.trim()) ||
    ctx.locationPlaceId ||
    (ctx.locationLatLng && Number.isFinite(ctx.locationLatLng.lat) && Number.isFinite(ctx.locationLatLng.lng))
  );
  const body = [
    heading('Appointment Rescheduled'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Your appointment has been rescheduled. Here are the updated details:`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('New Date', formatDate(ctx.newStartTime)),
      detailRow('New Time', `${formatTime(ctx.newStartTime)} &ndash; ${formatTime(ctx.newEndTime)}`),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
    ].join('')),
    paragraph(`<span style="color:#71717a;">Previous: ${formatDate(ctx.previousStartTime)} at ${formatTime(ctx.previousStartTime)}</span>`),
    hasBookingLocation
      ? locationLine({
          text: ctx.location,
          placeId: ctx.locationPlaceId,
          latLng: ctx.locationLatLng,
          label: 'Service location',
        })
      : '',
    ctx.businessAddress
      ? locationLine({ text: ctx.businessAddress, label: hasBookingLocation ? 'Business' : 'Location' })
      : '',
    paragraph('If you have any questions, please contact us.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingCancelledTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
}): { subject: string; html: string } {
  const subject = `Your appointment with ${ctx.businessName} has been cancelled`;
  const body = [
    heading('Appointment Cancelled'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Your appointment has been cancelled.`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Date', formatDate(ctx.startTime)),
      detailRow('Time', formatTime(ctx.startTime)),
    ].join('')),
    paragraph('If you would like to rebook, please visit our booking page or contact us directly.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingCreatedTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
  endTime?: Date | string;
  staffName?: string;
  bookingId: string;
  location?: string | null;
  businessUrl?: string;
}): { subject: string; html: string } {
  const subject = `Booking request received — ${ctx.businessName}`;
  const body = [
    heading('Booking Request Received'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Thank you for booking with ${ctx.businessName}. Your appointment request has been received and is pending confirmation.`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Date', formatDate(ctx.startTime)),
      ctx.endTime ? detailRow('Time', `${formatTime(ctx.startTime)} &ndash; ${formatTime(ctx.endTime)}`) : detailRow('Time', formatTime(ctx.startTime)),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
      detailRow('Reference', ctx.bookingId.slice(-8).toUpperCase()),
    ].join('')),
    paragraph('You will receive another email once your booking is confirmed. If you have any questions, please contact us.'),
    ctx.businessUrl ? ctaButton('View Booking', ctx.businessUrl) : '',
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingCompletedTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
  staffName?: string;
  bookingId: string;
}): { subject: string; html: string } {
  const subject = `Thank you for visiting ${ctx.businessName}`;
  const body = [
    heading('Thank You!'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`Thank you for choosing ${ctx.businessName}. We hope you enjoyed your ${ctx.serviceName} appointment.`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Date', formatDate(ctx.startTime)),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
      detailRow('Reference', ctx.bookingId.slice(-8).toUpperCase()),
    ].join('')),
    paragraph('We would love to see you again. Feel free to book your next appointment anytime.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}

export function bookingNoShowTemplate(ctx: TemplateContext & {
  serviceName: string;
  startTime: Date | string;
  staffName?: string;
  bookingId: string;
  rescheduleUrl?: string;
}): { subject: string; html: string } {
  const subject = `We missed you — ${ctx.businessName}`;
  const body = [
    heading('You Missed Your Appointment'),
    paragraph(`Hi ${ctx.customerName},`),
    paragraph(`We noticed you were not able to make it to your ${ctx.serviceName} appointment scheduled for ${formatDate(ctx.startTime)}.`),
    detailTable([
      detailRow('Service', ctx.serviceName),
      detailRow('Scheduled', `${formatDate(ctx.startTime)} at ${formatTime(ctx.startTime)}`),
      ctx.staffName ? detailRow('With', ctx.staffName) : '',
      detailRow('Reference', ctx.bookingId.slice(-8).toUpperCase()),
    ].join('')),
    paragraph('Life happens — no worries at all. If you would like to reschedule, just tap the button below.'),
    ctx.rescheduleUrl ? ctaButton('Reschedule Appointment', ctx.rescheduleUrl) : '',
    paragraph('If you have any questions, reply to this email or give us a call.'),
  ].join('');
  return { subject, html: baseLayout(ctx, subject, body) };
}
