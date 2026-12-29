-- Sales levels (PRD 4.8, 29 Dec 2026). Expand only: two nullable columns.
CREATE TYPE "SalesLevel" AS ENUM ('EXECUTIVE', 'TEAM_LEAD', 'MANAGEMENT');

ALTER TABLE "User" ADD COLUMN "salesLevel" "SalesLevel", ADD COLUMN "salesLeadId" TEXT;

CREATE INDEX "User_salesLeadId_idx" ON "User"("salesLeadId");

ALTER TABLE "User" ADD CONSTRAINT "User_salesLeadId_fkey" FOREIGN KEY ("salesLeadId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
