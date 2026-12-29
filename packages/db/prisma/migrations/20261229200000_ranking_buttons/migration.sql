-- Rankings buttons as in SERP Console (PRD 6.4): verified Excel, resend, urgent, delete run, report type.
ALTER TABLE "RankingCheck" ADD COLUMN "editedAt" TIMESTAMP(3), ADD COLUMN "verifiedFilename" TEXT;
ALTER TABLE "RankingReport" ADD COLUMN "sendCount" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "sentManually" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RankingClientSetting" ADD COLUMN "reportConfirmed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RankingRun" ADD COLUMN "urgent" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "urgentReason" TEXT, ADD COLUMN "urgentById" TEXT;

CREATE TABLE "RankingDeletedRun" (
    "externalId" TEXT NOT NULL,
    "deletedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RankingDeletedRun_pkey" PRIMARY KEY ("externalId")
);

-- Reports already sent count as one send; a client on the consolidated report has been decided.
UPDATE "RankingReport" SET "sendCount" = 1 WHERE "status" = 'SENT';
UPDATE "RankingClientSetting" SET "reportConfirmed" = true WHERE "consolidated" = true;
