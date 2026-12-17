-- CreateEnum
CREATE TYPE "ContentSection" AS ENUM ('SEO_PACKAGE', 'SEO_NON_PACKAGE', 'ADV_PACKAGE', 'ADV_NON_PACKAGE', 'PAGES', 'STOPPED');

-- CreateEnum
CREATE TYPE "ContentKind" AS ENUM ('BLOG', 'WEB_PAGES', 'NEW_PAGES', 'CONTENT_CHANGES');

-- CreateTable
CREATE TABLE "ContentItem" (
    "id" TEXT NOT NULL,
    "month" CHAR(7) NOT NULL,
    "section" "ContentSection" NOT NULL,
    "clientId" TEXT NOT NULL,
    "kind" "ContentKind" NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "done" INTEGER NOT NULL DEFAULT 0,
    "words" TEXT,
    "writerId" TEXT,
    "askedById" TEXT,
    "dueDate" DATE,
    "steps" JSONB NOT NULL DEFAULT '{}',
    "hold" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "link" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentItem_month_section_idx" ON "ContentItem"("month", "section");

-- CreateIndex
CREATE INDEX "ContentItem_clientId_idx" ON "ContentItem"("clientId");

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_writerId_fkey" FOREIGN KEY ("writerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_askedById_fkey" FOREIGN KEY ("askedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

