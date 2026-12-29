-- Sales incentives (PRD 4.10, 29 Dec 2026). Expand only: two new tables.
CREATE TABLE "IncentiveRate" (
    "department" "Department" NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IncentiveRate_pkey" PRIMARY KEY ("department")
);

CREATE TABLE "Incentive" (
    "id" TEXT NOT NULL,
    "billingRequestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "percent" DECIMAL(5,2),
    "paidOutAt" TIMESTAMP(3),
    "paidOutById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Incentive_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Incentive_billingRequestId_key" ON "Incentive"("billingRequestId");
CREATE INDEX "Incentive_userId_idx" ON "Incentive"("userId");

ALTER TABLE "Incentive" ADD CONSTRAINT "Incentive_billingRequestId_fkey" FOREIGN KEY ("billingRequestId") REFERENCES "BillingRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Incentive" ADD CONSTRAINT "Incentive_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
