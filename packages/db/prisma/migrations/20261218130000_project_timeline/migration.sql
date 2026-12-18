-- Client timeline (PRD 1.1): length in days the PM picked, and days per stage when set.
ALTER TABLE "Project" ADD COLUMN "timelineDays" INTEGER;
ALTER TABLE "Project" ADD COLUMN "timelinePlan" JSONB;
