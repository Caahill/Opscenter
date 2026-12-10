-- Weekly Plan (PRD 1.5 weekly plan, Loop parity): one row per priority a person plans for a week.
-- CreateTable
CREATE TABLE "PlanItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekOf" TIMESTAMP(3) NOT NULL,
    "day" TIMESTAMP(3),
    "projectId" TEXT,
    "title" TEXT NOT NULL,
    "taskId" TEXT,
    "statusType" "StatusType" NOT NULL DEFAULT 'NOT_STARTED',
    "handoffTaskId" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanItem_userId_weekOf_idx" ON "PlanItem"("userId", "weekOf");

-- CreateIndex
CREATE INDEX "PlanItem_weekOf_idx" ON "PlanItem"("weekOf");

-- CreateIndex
CREATE INDEX "PlanItem_taskId_idx" ON "PlanItem"("taskId");

-- AddForeignKey
ALTER TABLE "PlanItem" ADD CONSTRAINT "PlanItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanItem" ADD CONSTRAINT "PlanItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanItem" ADD CONSTRAINT "PlanItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanItem" ADD CONSTRAINT "PlanItem_handoffTaskId_fkey" FOREIGN KEY ("handoffTaskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

