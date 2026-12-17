-- Access Admin gives one person on top of their roles (Content Tracker, PRD 1.5).
ALTER TABLE "User" ADD COLUMN "extraAccess" TEXT[] DEFAULT ARRAY[]::TEXT[];
