-- Ranking report attachments and consolidated reports (PRD 6.4, like SERP Console). Additive only.
ALTER TABLE "RankingReport" ADD COLUMN "attachRanking" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "RankingClientSetting" ADD COLUMN "consolidated" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "RankingReportFile" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RankingReportFile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RankingReportFile_reportId_idx" ON "RankingReportFile"("reportId");
ALTER TABLE "RankingReportFile" ADD CONSTRAINT "RankingReportFile_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "RankingReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RankingConsolidated" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "newestOn" DATE NOT NULL,
    "dateColumns" INTEGER NOT NULL,
    "keywordCount" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "reportId" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RankingConsolidated_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RankingConsolidated_clientId_department_key" ON "RankingConsolidated"("clientId", "department");
ALTER TABLE "RankingConsolidated" ADD CONSTRAINT "RankingConsolidated_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
