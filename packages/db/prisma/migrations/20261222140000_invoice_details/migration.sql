-- Invoice details kept on the client and its services; billing requests get an Approved step (22 Dec 2026). Additive only.
ALTER TYPE "BillingStatus" ADD VALUE 'APPROVED' BEFORE 'INVOICED';
ALTER TABLE "Client" ADD COLUMN "billingAddressEnc" BYTEA;
ALTER TABLE "Project" ADD COLUMN "packageDetails" TEXT;
ALTER TABLE "Project" ADD COLUMN "duration" TEXT;
