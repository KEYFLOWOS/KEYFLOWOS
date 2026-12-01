-- V1-AR-ACCESS-2 (D-376, AR-09): opt-in flag for the public community listing.
-- Off by default: the anonymous community profile answers only for a business that turned it on.
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "public_listing" BOOLEAN NOT NULL DEFAULT false;
