import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { visibilityClause } from '../../modules/crm/crm-permissions.helper';
import { contactWhereBase } from '../../modules/crm/crm.helpers';
import type { TimelineViewer } from '../../modules/timeline/timeline-visibility';

/**
 * W7-BRIEFINGS-REST (review SEC-W6BS-1; owner ruling D-63, as W5/W6 applied it to the morning and
 * end-of-day briefings): which contacts a briefing may name to a member. A contact-bearing item (a
 * slow payer, a chase bound to a contact) is served only for a contact the member may open: crm read
 * and the rule GET contacts/:contactId applies (the tenant predicate, deletedAt null, visibilityClause
 * M7). A briefing's prose is written by a model from contact names, so a line that names a contact the
 * member may not open is withheld too: `namesHidden` matches, as whole words and case-folded, the full
 * name (first and last name, any run of spaces between), the display name and the email of each
 * contact the briefing draws on (`drawsOn`) that the member may not open.
 * A member visibilityClause does not restrict (the OWNER, a SUPER_ADMIN) with crm read opens every one.
 *
 * Review CR-W7BR-1: a hidden contact's bare first or last name is not matched on its own. It is often
 * a common word ('Chase', 'Will', 'Cash'), and matching it withheld every line using that word from
 * every restricted member: each 'Chase <invoice>' item of the revenue briefing, a weekly summary
 * saying 'you will improve cash flow'. A contact with a single name is matched by it (it is the full name).
 */
export interface BriefingContactRule {
  /** Whether the member may open this contact. */
  opens(contactId: string | null | undefined): boolean;
  /** Whether this text names a contact the briefing draws on that the member may not open. */
  namesHidden(text: string | null | undefined): boolean;
}

const OPENS_EVERY_CONTACT: BriefingContactRule = { opens: () => true, namesHidden: () => false };

export async function briefingContactRule(
  prisma: PrismaService,
  viewer: TimelineViewer,
  drawsOn: Prisma.ContactWhereInput,
): Promise<BriefingContactRule> {
  const readsCrm = viewer.readable.has('crm');
  const clause = readsCrm ? visibilityClause(viewer.crmAccess, viewer.userId) : null;
  if (readsCrm && !clause) return OPENS_EVERY_CONTACT;
  const candidates = await prisma.client.contact.findMany({
    where: { AND: [contactWhereBase(viewer.businessId), drawsOn] },
    select: { id: true, firstName: true, lastName: true, displayName: true, email: true },
  });
  const open = new Set<string>();
  if (readsCrm && candidates.length > 0) {
    const visible = await prisma.client.contact.findMany({
      where: { AND: [contactWhereBase(viewer.businessId), { id: { in: candidates.map((c) => c.id) } }, clause as Prisma.ContactWhereInput] },
      select: { id: true },
    });
    for (const row of visible) open.add(row.id);
  }
  const names = new Set<string>();
  for (const c of candidates) {
    if (open.has(c.id)) continue;
    // CR-W7BR-1: the full name, display name and email, never a bare first or last name on its own.
    for (const name of [c.displayName, `${c.firstName ?? ''} ${c.lastName ?? ''}`, c.email]) {
      const words = (name ?? '').trim().split(/\s+/).filter((w) => w.length > 0);
      if (words.join(' ').length < 2) continue;
      names.add(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
    }
  }
  const hidden = names.size > 0 ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...names].join('|')})(?![\\p{L}\\p{N}])`, 'iu') : null;
  return {
    opens: (contactId) => typeof contactId === 'string' && open.has(contactId),
    namesHidden: (text) => !!hidden && typeof text === 'string' && hidden.test(text),
  };
}
