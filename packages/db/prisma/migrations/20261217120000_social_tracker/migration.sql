-- PRD 1.5 Social Media Tracker (17 Dec 2026): posts moving through the team flow, and the monthly report tick.
-- CreateEnum
CREATE TYPE "SocialStep" AS ENUM ('CONTENT_PLAN', 'CHECKLIST', 'PLAN_APPROVAL', 'DESIGN', 'INTERNAL_REVIEW', 'CREATIVE_APPROVAL', 'APPROVED', 'POSTED');

-- CreateEnum
CREATE TYPE "SocialKind" AS ENUM ('STATIC', 'CAROUSEL', 'REEL', 'STORY', 'OTHER');

-- CreateTable
CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL,
    "month" CHAR(7) NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL DEFAULT 'STATIC',
    "step" "SocialStep" NOT NULL DEFAULT 'CONTENT_PLAN',
    "stepAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "designerId" TEXT,
    "reviewerId" TEXT,
    "dueDate" DATE,
    "postOn" DATE,
    "link" TEXT,
    "note" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialReport" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" CHAR(7) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" TEXT NOT NULL,

    CONSTRAINT "SocialReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialPost_month_idx" ON "SocialPost"("month");

-- CreateIndex
CREATE INDEX "SocialPost_clientId_idx" ON "SocialPost"("clientId");

-- CreateIndex
CREATE INDEX "SocialPost_step_idx" ON "SocialPost"("step");

-- CreateIndex
CREATE UNIQUE INDEX "SocialReport_clientId_month_key" ON "SocialReport"("clientId", "month");

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_designerId_fkey" FOREIGN KEY ("designerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialReport" ADD CONSTRAINT "SocialReport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

