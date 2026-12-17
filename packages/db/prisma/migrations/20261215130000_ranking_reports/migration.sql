-- Ranking reports (PRD 6.4 Reports). Additive only.
CREATE TABLE "RankingReport" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "variant" TEXT NOT NULL DEFAULT 'REGULAR',
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "contactIds" TEXT[],
    "ccContactIds" TEXT[],
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "communicationId" TEXT,
    CONSTRAINT "RankingReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RankingReport_checkId_key" ON "RankingReport"("checkId");
ALTER TABLE "RankingReport" ADD CONSTRAINT "RankingReport_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "RankingCheck"("id") ON DELETE CASCADE ON UPDATE CASCADE;
