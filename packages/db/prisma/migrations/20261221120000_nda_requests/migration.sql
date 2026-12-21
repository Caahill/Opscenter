-- NDA requests: asked for by the client's PM or Admin, made by the NDA maker, approved by whoever asked, emailed to the client contact.
CREATE TYPE "NdaStatus" AS ENUM ('REQUESTED', 'AWAITING_APPROVAL', 'SENT', 'CANCELLED');

CREATE TABLE "NdaRequest" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "note" TEXT,
    "status" "NdaStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT NOT NULL,
    "fileKey" TEXT,
    "fileName" TEXT,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMP(3),
    "changeNote" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "communicationId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NdaRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NdaRequest_clientId_idx" ON "NdaRequest"("clientId");
CREATE INDEX "NdaRequest_status_idx" ON "NdaRequest"("status");

ALTER TABLE "NdaRequest" ADD CONSTRAINT "NdaRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NdaRequest" ADD CONSTRAINT "NdaRequest_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
