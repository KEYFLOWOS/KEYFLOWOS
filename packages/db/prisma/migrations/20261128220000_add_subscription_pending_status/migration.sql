-- AlterEnum: P312 (D-335) add PENDING status for owner-submitted manual subscription payments awaiting verification
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PENDING';
