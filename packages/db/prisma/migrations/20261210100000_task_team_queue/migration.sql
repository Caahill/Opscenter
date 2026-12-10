-- Team queue (PRD 1.5 task hub, Loop parity): a task given to a whole team waits here until someone takes it.
ALTER TABLE "Task" ADD COLUMN "queuedAt" TIMESTAMP(3);

CREATE INDEX "Task_teamId_queuedAt_idx" ON "Task"("teamId", "queuedAt");
CREATE INDEX "Task_createdById_statusType_idx" ON "Task"("createdById", "statusType");
