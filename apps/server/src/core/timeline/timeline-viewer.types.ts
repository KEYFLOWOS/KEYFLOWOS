import type { CanonicalModule } from '../authority/module-vocabulary';
import type { CrmAccess } from '../crm/crm-permissions.helper';

/** The caller of a feed read, as timeline and briefing visibility rules need them. */
export interface TimelineViewer {
  readonly businessId: string;
  readonly userId: string;
  /** SUPER_ADMIN, OWNER or ADMIN: may read rows of a module the table does not map (D-63). */
  readonly readsUnmapped: boolean;
  /**
   * Owner ruling D-118 (W11-D118-NAME-MISMATCH-OWNER-ONLY): SUPER_ADMIN, or the D-116 owner
   * (an OWNER-role Membership of the business; D-125: a co-owner holding OWNER is the owner,
   * a recorded Business.ownerId holding only ADMIN or STAFF is not). May read a D-115 withheld
   * row whose reason is not 'source_gone' (d115WithheldOwnerOnly). Absent reads as false
   * (fail closed).
   */
  readonly readsOwnerWithheld?: boolean;
  /** The canonical modules this member reads. */
  readonly readable: ReadonlySet<CanonicalModule>;
  /** The member's CRM access, for contact visibility (visibilityClause). */
  readonly crmAccess: CrmAccess;
}
