-- Leave requests (22 Dec 2026): staff ask for leave, the Team Leader then HR approve. Additive only;
-- existing leave stays APPROVED.
ALTER TABLE "Leave" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "coverUserId" TEXT,
ADD COLUMN "tlApprovedById" TEXT,
ADD COLUMN "tlApprovedAt" TIMESTAMP(3),
ADD COLUMN "decidedById" TEXT,
ADD COLUMN "decidedAt" TIMESTAMP(3),
ADD COLUMN "decisionNote" TEXT;

CREATE INDEX "Leave_status_idx" ON "Leave"("status");
