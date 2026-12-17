-- Ranking client settings (PRD 6.4 Client management). Additive only.
CREATE TABLE "RankingClientSetting" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "variant" TEXT NOT NULL DEFAULT 'REGULAR',
    "contactIds" TEXT[],
    "ccContactIds" TEXT[],
    "notes" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RankingClientSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RankingClientSetting_clientId_department_key" ON "RankingClientSetting"("clientId", "department");
ALTER TABLE "RankingClientSetting" ADD CONSTRAINT "RankingClientSetting_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
