-- Accounts (PRD 4.11, 29 Dec 2026). Expand only: GST and a remark on invoice requests, payments, expenses, bank debits.
ALTER TABLE "BillingRequest" ADD COLUMN "gst" DECIMAL(14,2), ADD COLUMN "accountsRemark" TEXT;

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "billingRequestId" TEXT NOT NULL,
    "receivedOn" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "tds" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Payment_billingRequestId_idx" ON "Payment"("billingRequestId");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_billingRequestId_fkey" FOREIGN KEY ("billingRequestId") REFERENCES "BillingRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Requests already marked paid count as paid in full, so nothing old shows as outstanding.
INSERT INTO "Payment" ("id", "billingRequestId", "receivedOn", "amount", "note")
SELECT 'pay_' || "id", "id", COALESCE("paidAt", "updatedAt")::date, "amount", 'Marked paid before payments were recorded'
FROM "BillingRequest" WHERE "status" = 'PAID' AND "amount" > 0;

CREATE TABLE "BankDebit" (
    "id" TEXT NOT NULL,
    "debitedOn" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "account" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "notExpense" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankDebit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BankDebit_debitedOn_idx" ON "BankDebit"("debitedOn");

CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "paidOn" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "particulars" TEXT NOT NULL,
    "vendor" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "operations" DECIMAL(14,2),
    "sales" DECIMAL(14,2),
    "remarks" TEXT,
    "source" TEXT,
    "inCash" BOOLEAN NOT NULL DEFAULT false,
    "bankDebitId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Expense_paidOn_idx" ON "Expense"("paidOn");
CREATE INDEX "Expense_bankDebitId_idx" ON "Expense"("bankDebitId");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_bankDebitId_fkey" FOREIGN KEY ("bankDebitId") REFERENCES "BankDebit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
