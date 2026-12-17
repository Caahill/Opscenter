-- Ranking runs started in Ops Hub (PRD 6.4 New run). Additive only.
CREATE TABLE "RankingRun" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "sourceFilename" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "totalRows" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "slotId" TEXT,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "checkId" TEXT,
    CONSTRAINT "RankingRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RankingRunRow" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "keyword" TEXT NOT NULL,
    "fullUrl" TEXT,
    "targetUrl" TEXT NOT NULL,
    "concatenate" TEXT,
    "locationName" TEXT NOT NULL,
    "seDomain" TEXT NOT NULL,
    "languageName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "position" INTEGER,
    "display" TEXT,
    "rankingUrl" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    CONSTRAINT "RankingRunRow_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RankingRun_checkId_key" ON "RankingRun"("checkId");
CREATE INDEX "RankingRun_status_queuedAt_idx" ON "RankingRun"("status", "queuedAt");
CREATE INDEX "RankingRun_clientId_department_idx" ON "RankingRun"("clientId", "department");
CREATE INDEX "RankingRunRow_runId_status_idx" ON "RankingRunRow"("runId", "status");
ALTER TABLE "RankingRun" ADD CONSTRAINT "RankingRun_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RankingRunRow" ADD CONSTRAINT "RankingRunRow_runId_fkey" FOREIGN KEY ("runId") REFERENCES "RankingRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
