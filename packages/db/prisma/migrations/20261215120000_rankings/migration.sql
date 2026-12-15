-- Ranking dashboard (PRD 6.4). Additive only.
CREATE TABLE "RankingCheck" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "checkedOn" DATE NOT NULL,
    "baselineOn" DATE,
    "reportSentAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RankingCheck_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RankingKeyword" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "position" INTEGER,
    "previousPosition" INTEGER,
    "baselinePosition" INTEGER,
    "rankingUrl" TEXT,
    CONSTRAINT "RankingKeyword_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RankingCheck_externalId_key" ON "RankingCheck"("externalId");
CREATE INDEX "RankingCheck_clientId_checkedOn_idx" ON "RankingCheck"("clientId", "checkedOn");
CREATE INDEX "RankingCheck_department_checkedOn_idx" ON "RankingCheck"("department", "checkedOn");
CREATE UNIQUE INDEX "RankingKeyword_checkId_keyword_key" ON "RankingKeyword"("checkId", "keyword");

ALTER TABLE "RankingCheck" ADD CONSTRAINT "RankingCheck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RankingKeyword" ADD CONSTRAINT "RankingKeyword_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "RankingCheck"("id") ON DELETE CASCADE ON UPDATE CASCADE;
