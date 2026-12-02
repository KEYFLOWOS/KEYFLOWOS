/**
 * FU-L-088 BOOKING-FORFEIT-EVENT (SEC-GJ-2): every contact event type the
 * bookings module logs is canonical.
 *
 * CrmTimelineService.logContactEvent refuses a type that is not in
 * CONTACT_EVENT_TYPES (400 "Unknown ContactEvent type"). forfeitPaidDeposit
 * logged `booking.deposit_forfeited`, which was not in the list, so a customer
 * cancel of a paid-deposit booking answered 400 after the cancel committed and
 * the booking.cancelled follow-ups never ran. The real-database proof is
 * test/booking-forfeit-event.integration.test.ts; this spec is the source
 * guard for the class: a type written at a call site in this module without
 * being added to the canonical list fails here, without a database.
 *
 *   CET-01 RED-BEFORE  every `type: '<literal>'` passed to logContactEvent in
 *                      src/modules/bookings (non-spec sources) is canonical
 *   CET-02 RED-BEFORE  booking.deposit_forfeited is canonical, in delivery_operations,
 *                      with its own label
 */
import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  CONTACT_EVENT_TYPES_BY_CATEGORY,
  getContactEventLabel,
  isCanonicalContactEventType,
} from '@keyflow/shared';

const DIR = __dirname;

function sources(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return sources(full);
      return e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') && !e.name.endsWith('.test.ts') ? [full] : [];
    });
}

/** The literal `type:` of every logContactEvent({...}) call in the module. */
function loggedTypes(): Array<{ file: string; type: string }> {
  const found: Array<{ file: string; type: string }> = [];
  for (const file of sources(DIR)) {
    const src = fs.readFileSync(file, 'utf8');
    const call = /logContactEvent\(\{([\s\S]*?)\}\)/g;
    let m: RegExpExecArray | null;
    while ((m = call.exec(src))) {
      const t = /\btype:\s*'([^']+)'/.exec(m[1]);
      if (t) found.push({ file: path.relative(DIR, file), type: t[1] });
    }
  }
  return found;
}

describe('FU-L-088 the bookings module logs only canonical contact event types', () => {
  it('CET-01 RED-BEFORE: every literal type passed to logContactEvent is in CONTACT_EVENT_TYPES', () => {
    const types = loggedTypes();
    // The scan finds the module's writers (create, confirm, complete, cancel,
    // forfeit, reschedule, waitlist offer); an empty scan proves nothing.
    expect(types.map((t) => t.type)).toEqual(
      expect.arrayContaining(['booking.created', 'booking.cancelled', 'booking.deposit_forfeited', 'booking.waitlist_offered']),
    );
    const unknown = types.filter((t) => !isCanonicalContactEventType(t.type));
    expect(unknown, 'add the type to CONTACT_EVENT_TYPES (packages/shared/src/contact-events.ts)').toEqual([]);
  });

  it('CET-02 RED-BEFORE: booking.deposit_forfeited is canonical, a delivery_operations type, with its own label', () => {
    expect(isCanonicalContactEventType('booking.deposit_forfeited')).toBe(true);
    expect(CONTACT_EVENT_TYPES_BY_CATEGORY.delivery_operations as readonly string[]).toContain('booking.deposit_forfeited');
    expect(getContactEventLabel('booking.deposit_forfeited')).toBe('Booking deposit forfeited');
  });
});
