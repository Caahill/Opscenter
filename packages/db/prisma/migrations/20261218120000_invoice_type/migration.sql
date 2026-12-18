-- Proforma or Tax invoice, picked by Accounts when uploading (PRD 4.4).
CREATE TYPE "InvoiceType" AS ENUM ('PROFORMA', 'TAX');
ALTER TABLE "BillingRequest" ADD COLUMN "invoiceType" "InvoiceType";
