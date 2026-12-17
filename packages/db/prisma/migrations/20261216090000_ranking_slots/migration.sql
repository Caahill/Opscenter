-- Ranking run slots (PRD 6.4 Run slots). Additive only.
CREATE TABLE "RankingSlot" (
    "id" TEXT NOT NULL,
    "department" "Department" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 180,
    "repeatDays" INTEGER,
    "clientIds" TEXT[],
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RankingSlot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RankingSlot_startsAt_idx" ON "RankingSlot"("startsAt");
