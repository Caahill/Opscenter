-- Pods (PRD 9, 29 Dec 2026): office spaces and their bookings, plus the interview length.
-- Expand only: new tables, one new column with a default; nothing existing is dropped.

-- Two live bookings on one space can never overlap. Needs btree_gist for "spaceId WITH =".
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE "PodBookingKind" AS ENUM ('INTERVIEW', 'MEETING');

ALTER TABLE "RecruitInterview" ADD COLUMN "durationMinutes" INTEGER NOT NULL DEFAULT 60;

CREATE TABLE "PodSpace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PodSpace_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PodSpace_name_key" ON "PodSpace"("name");

CREATE TABLE "PodBooking" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "kind" "PodBookingKind" NOT NULL,
    "bookedById" TEXT NOT NULL,
    "interviewId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PodBooking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PodBooking_ends_after_start" CHECK ("endsAt" > "startsAt"),
    -- Times are UTC. "[)" lets one booking end at 11:00 and the next start at 11:00.
    CONSTRAINT "PodBooking_no_overlap" EXCLUDE USING gist (
        "spaceId" WITH =,
        tsrange("startsAt", "endsAt", '[)') WITH &&
    ) WHERE ("cancelledAt" IS NULL)
);

CREATE INDEX "PodBooking_startsAt_idx" ON "PodBooking"("startsAt");
CREATE INDEX "PodBooking_spaceId_startsAt_idx" ON "PodBooking"("spaceId", "startsAt");
CREATE INDEX "PodBooking_interviewId_idx" ON "PodBooking"("interviewId");

ALTER TABLE "PodBooking" ADD CONSTRAINT "PodBooking_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "PodSpace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PodBooking" ADD CONSTRAINT "PodBooking_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "RecruitInterview"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The three spaces SySpree has today. Admin can rename, add or switch them off in Ops Hub.
INSERT INTO "PodSpace" ("id", "name", "sortOrder") VALUES
    ('pod_conference', 'Conference Room', 1),
    ('pod_1', 'Pod 1', 2),
    ('pod_2', 'Pod 2', 3)
ON CONFLICT DO NOTHING;
