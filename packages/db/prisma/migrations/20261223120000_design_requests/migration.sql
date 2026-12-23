-- Design Tracker (23 Dec 2026): design work that is not a social post, and two more kinds.
ALTER TYPE "SocialKind" ADD VALUE 'AD_CREATIVE';
ALTER TYPE "SocialKind" ADD VALUE 'BANNER';

ALTER TABLE "SocialPost" ADD COLUMN "designRequest" BOOLEAN NOT NULL DEFAULT false;
