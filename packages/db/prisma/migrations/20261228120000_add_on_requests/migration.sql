-- Add-on requests (PRD 4.7, 28 Dec 2026). New table only; nothing existing changes.
CREATE TYPE "AddOnStatus" AS ENUM ('OPEN', 'QUOTED', 'WON', 'DECLINED');

CREATE TABLE "AddOnRequest" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AddOnStatus" NOT NULL DEFAULT 'OPEN',
    "requestedById" TEXT NOT NULL,
    "quotationId" TEXT,
    "closeNote" TEXT,
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AddOnRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AddOnRequest_quotationId_key" ON "AddOnRequest"("quotationId");
CREATE INDEX "AddOnRequest_projectId_idx" ON "AddOnRequest"("projectId");
CREATE INDEX "AddOnRequest_status_idx" ON "AddOnRequest"("status");

ALTER TABLE "AddOnRequest" ADD CONSTRAINT "AddOnRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AddOnRequest" ADD CONSTRAINT "AddOnRequest_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
