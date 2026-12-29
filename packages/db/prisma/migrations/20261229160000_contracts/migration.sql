-- Contracts (PRD 4.9, 29 Dec 2026). Expand only: one new table and one nullable column.
CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'SENT', 'SIGNED', 'CANCELLED');

CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "quotationId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT,
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "startsOn" DATE,
    "months" INTEGER,
    "clauses" JSONB,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "sentFileKey" TEXT,
    "communicationId" TEXT,
    "signedOn" DATE,
    "signedAt" TIMESTAMP(3),
    "signedFileKey" TEXT,
    "signedUploadedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Contract_number_key" ON "Contract"("number");
CREATE UNIQUE INDEX "Contract_quotationId_key" ON "Contract"("quotationId");
CREATE INDEX "Contract_clientId_idx" ON "Contract"("clientId");
CREATE INDEX "Contract_status_idx" ON "Contract"("status");

ALTER TABLE "Contract" ADD CONSTRAINT "Contract_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The contract an invoice request was asked for from.
ALTER TABLE "BillingRequest" ADD COLUMN "contractId" TEXT;
CREATE INDEX "BillingRequest_contractId_idx" ON "BillingRequest"("contractId");
ALTER TABLE "BillingRequest" ADD CONSTRAINT "BillingRequest_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Contract wording Admin edits under Quotation templates. A first draft: the gaps in square brackets
-- stop any contract from being sent until SySpree has filled them in.
INSERT INTO "QuoteTemplate" ("id", "name", "sections", "sortOrder", "updatedAt") VALUES
  ('qt_contract', 'Contract terms', '[
    {"title": "Services", "items": ["SySpree provides the services listed in this contract.", "Work outside the listed scope is quoted and agreed separately."]},
    {"title": "Fees and payment", "items": ["The client pays the fees listed in this contract, with taxes as shown.", "Each invoice is due within [days to pay an invoice] days of its date.", "SySpree may pause work while an invoice is overdue."]},
    {"title": "What the client provides", "items": ["The client gives content, access and approvals on time. Dates move when these are late."]},
    {"title": "Ending the contract", "items": ["Either side can end a monthly service with [days of notice] days of written notice.", "Work done up to the end date is billed and paid."]},
    {"title": "Ownership", "items": ["Final work belongs to the client once it is paid for in full.", "Third-party tools, fonts, images and plugins stay under their own licences."]},
    {"title": "Confidentiality", "items": ["Both sides keep each other''s private information confidential, during the contract and after it ends."]},
    {"title": "Results", "items": ["Search rankings and advertising results depend on third parties, so SySpree does not guarantee a specific result."]},
    {"title": "Law", "items": ["This contract follows the laws of India. Disputes go to the courts of [city]."]}
  ]', 5, CURRENT_TIMESTAMP);
