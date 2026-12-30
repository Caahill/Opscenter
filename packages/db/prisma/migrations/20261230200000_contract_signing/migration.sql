-- Signing a contract through a private link (PRD 4.9). Only a hash of the link's secret is stored.
ALTER TABLE "Contract" ADD COLUMN "signTokenHash" TEXT,
ADD COLUMN "signLinkExpiresAt" TIMESTAMP(3),
ADD COLUMN "signedOnline" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "Contract_signTokenHash_key" ON "Contract"("signTokenHash");
