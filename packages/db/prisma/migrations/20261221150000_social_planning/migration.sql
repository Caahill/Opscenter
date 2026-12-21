-- Social Media: client requests on posts, and each person's reminder time (21 Dec 2026).
ALTER TABLE "SocialPost" ADD COLUMN "clientRequest" TEXT;
ALTER TABLE "SocialPost" ADD COLUMN "clientRequestAt" TIMESTAMP(3);
ALTER TABLE "SocialPost" ADD COLUMN "clientRequestById" TEXT;
ALTER TABLE "User" ADD COLUMN "socialRemindHour" INTEGER DEFAULT 10;
ALTER TABLE "User" ADD COLUMN "socialRemindDays" INTEGER NOT NULL DEFAULT 1;
