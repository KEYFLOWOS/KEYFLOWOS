/**
 * V1-AR-ACCESS-2 (owner ruling D-376): a community listing reachable by an
 * account that is not a member of the business shows the business only when it
 * opted in to the public listing and is not deleted, and shows only live
 * catalogue rows (products active and not deleted, services not deleted).
 * Shared by CommunityService (directory, trust signals) and
 * BusinessMatchingService (recommendations).
 */
export const LISTED_BUSINESS = { publicListing: true, deletedAt: null } as const;
export const LIVE_PRODUCT = { isActive: true, deletedAt: null } as const;
export const LIVE_SERVICE = { deletedAt: null } as const;
