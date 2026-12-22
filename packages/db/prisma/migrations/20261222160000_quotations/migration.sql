-- CreateEnum
CREATE TYPE "QuoteUnit" AS ENUM ('ONE_TIME', 'MONTHLY');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'REPLIED', 'WON', 'LOST', 'CANCELLED');

-- AlterEnum
ALTER TYPE "ClientStatus" ADD VALUE 'LEAD';

-- CreateTable
CREATE TABLE "QuotePrice" (
    "id" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" "QuoteUnit" NOT NULL DEFAULT 'ONE_TIME',
    "price" DECIMAL(65,30),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "timeline" JSONB NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuotePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL,
    "notes" TEXT,
    "validUntil" DATE NOT NULL,
    "gstPercent" DECIMAL(65,30),
    "subtotal" DECIMAL(65,30) NOT NULL,
    "tax" DECIMAL(65,30) NOT NULL,
    "total" DECIMAL(65,30) NOT NULL,
    "createdById" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "communicationId" TEXT,
    "repliedAt" TIMESTAMP(3),
    "lastReminderAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "lostReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "priceId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" "QuoteUnit" NOT NULL,
    "price" DECIMAL(65,30) NOT NULL,
    "timeline" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_number_key" ON "Quotation"("number");

-- CreateIndex
CREATE INDEX "Quotation_clientId_idx" ON "Quotation"("clientId");

-- CreateIndex
CREATE INDEX "Quotation_status_idx" ON "Quotation"("status");

-- CreateIndex
CREATE INDEX "QuotationItem_quotationId_idx" ON "QuotationItem"("quotationId");

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Starting price list (PRD 4.6): prices are left empty for Admin to fill in.
INSERT INTO "QuotePrice" ("id", "group", "name", "description", "unit", "currency", "timeline", "sortOrder", "updatedAt") VALUES
  ('qp_seo_keywords', 'SEO', 'SEO - Keywords', 'Keyword research and ranking for the agreed keywords.', 'MONTHLY', 'INR', '[{"phase":"Keyword analysis","weeks":1},{"phase":"On-page optimisation","weeks":3},{"phase":"Backlinks and monthly report","weeks":4}]', 10, CURRENT_TIMESTAMP),
  ('qp_seo_aeo_geo', 'SEO', 'SEO + AEO + GEO', 'Search, answer engine and AI search (generative engine) optimisation.', 'MONTHLY', 'INR', '[{"phase":"Audit and keyword analysis","weeks":2},{"phase":"On-page, AEO and GEO setup","weeks":4},{"phase":"Backlinks, content and monthly report","weeks":4}]', 20, CURRENT_TIMESTAMP),
  ('qp_web_basic_cms', 'Web development', 'Basic website (with CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":1},{"phase":"Development","weeks":2},{"phase":"Testing and go live","weeks":1}]', 30, CURRENT_TIMESTAMP),
  ('qp_web_basic', 'Web development', 'Basic website (without CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":1},{"phase":"Development","weeks":1},{"phase":"Testing and go live","weeks":1}]', 40, CURRENT_TIMESTAMP),
  ('qp_web_adv_cms', 'Web development', 'Advanced website (with CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":2},{"phase":"Development","weeks":4},{"phase":"Testing and go live","weeks":1}]', 50, CURRENT_TIMESTAMP),
  ('qp_web_adv', 'Web development', 'Advanced website (without CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":2},{"phase":"Development","weeks":3},{"phase":"Testing and go live","weeks":1}]', 60, CURRENT_TIMESTAMP),
  ('qp_web_ecom_cms', 'Web development', 'E-commerce website (with CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":2},{"phase":"Development and products","weeks":5},{"phase":"Payments, testing and go live","weeks":1}]', 70, CURRENT_TIMESTAMP),
  ('qp_web_ecom', 'Web development', 'E-commerce website (without CMS)', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":2},{"phase":"Development and products","weeks":6},{"phase":"Payments, testing and go live","weeks":1}]', 80, CURRENT_TIMESTAMP),
  ('qp_web_woo', 'Web development', 'WooCommerce website', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design","weeks":2},{"phase":"Development and products","weeks":4},{"phase":"Payments, testing and go live","weeks":1}]', 90, CURRENT_TIMESTAMP),
  ('qp_web_wix', 'Web development', 'Wix website', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Design and build","weeks":2},{"phase":"Testing and go live","weeks":1}]', 100, CURRENT_TIMESTAMP),
  ('qp_web_shopify', 'Web development', 'Shopify store', NULL, 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":1},{"phase":"Theme and design","weeks":2},{"phase":"Products and setup","weeks":2},{"phase":"Payments, testing and go live","weeks":1}]', 110, CURRENT_TIMESTAMP),
  ('qp_web_custom', 'Web development', 'Custom website', 'Built to the client''s requirements; price and timeline after the requirements call.', 'ONE_TIME', 'INR', '[{"phase":"Requirements and sitemap","weeks":2},{"phase":"Design","weeks":2},{"phase":"Development","weeks":6},{"phase":"Testing and go live","weeks":2}]', 120, CURRENT_TIMESTAMP);
