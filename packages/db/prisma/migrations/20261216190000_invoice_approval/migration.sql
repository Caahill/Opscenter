-- Invoice approval (PRD 4.4): Accounts uploads the invoice PDF, the person who asked approves it,
-- then it is emailed to the client's billing contact. Additive only.
ALTER TYPE "BillingStatus" ADD VALUE 'AWAITING_APPROVAL' BEFORE 'INVOICED';

ALTER TABLE "BillingRequest"
  ADD COLUMN "invoiceFileKey" TEXT,
  ADD COLUMN "invoiceFileName" TEXT,
  ADD COLUMN "invoiceUploadedById" TEXT,
  ADD COLUMN "invoiceUploadedAt" TIMESTAMP(3),
  ADD COLUMN "approvedById" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "sentAt" TIMESTAMP(3),
  ADD COLUMN "communicationId" TEXT;
