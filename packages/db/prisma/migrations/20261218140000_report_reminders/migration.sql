-- Client report reminders: weekly or monthly report, its day, and the due date last marked sent.
CREATE TYPE "ReportFrequency" AS ENUM ('WEEKLY', 'MONTHLY');
ALTER TABLE "Project" ADD COLUMN "reportFrequency" "ReportFrequency";
ALTER TABLE "Project" ADD COLUMN "reportDay" INTEGER;
ALTER TABLE "Project" ADD COLUMN "reportSentFor" TEXT;
