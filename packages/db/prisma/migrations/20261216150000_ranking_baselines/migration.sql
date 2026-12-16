-- Previous rankings uploaded for a client (PRD 6.4 Upload previous ranking). Additive only.
CREATE TABLE "RankingBaseline" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "sourceFilename" TEXT NOT NULL,
    "baselineOn" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RankingBaseline_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RankingBaselineRow" (
    "id" TEXT NOT NULL,
    "baselineId" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "normalizedKeyword" TEXT NOT NULL,
    "position" INTEGER,
    "display" TEXT,
    CONSTRAINT "RankingBaselineRow_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RankingBaseline_clientId_department_baselineOn_idx" ON "RankingBaseline"("clientId", "department", "baselineOn");
CREATE UNIQUE INDEX "RankingBaselineRow_baselineId_normalizedKeyword_key" ON "RankingBaselineRow"("baselineId", "normalizedKeyword");
ALTER TABLE "RankingBaseline" ADD CONSTRAINT "RankingBaseline_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RankingBaselineRow" ADD CONSTRAINT "RankingBaselineRow_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "RankingBaseline"("id") ON DELETE CASCADE ON UPDATE CASCADE;
