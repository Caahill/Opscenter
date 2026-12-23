-- CreateEnum
CREATE TYPE "RecruitStage" AS ENUM ('RESUME_RECEIVED', 'NEEDS_REVIEW', 'PENDING_CALL', 'CONTACTED', 'HR_SCHEDULED', 'HR_COMPLETED', 'HR_SHORTLISTED', 'HR_REJECTED', 'TECH_SCHEDULED', 'TECH_COMPLETED', 'TECH_SHORTLISTED', 'TECH_REJECTED', 'TASK_ASSIGNED', 'TASK_SUBMITTED', 'TASK_EVALUATION', 'SELECTED', 'OFFER_RELEASED', 'NEGOTIATION', 'OFFER_ACCEPTED', 'OFFER_DECLINED', 'JOINING_SCHEDULED', 'JOINED', 'REJECTED', 'ON_HOLD', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CallOutcome" AS ENUM ('NOT_CALLED', 'CONNECTED', 'NOT_REACHABLE', 'NO_ANSWER', 'BUSY', 'CALL_BACK', 'INTERESTED', 'NOT_INTERESTED', 'NUMBER_INVALID');

-- CreateEnum
CREATE TYPE "InterviewRound" AS ENUM ('HR', 'TECHNICAL', 'MANAGERIAL', 'FINAL', 'OTHER');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "RecruitSourceKind" AS ENUM ('JOB_BOARD', 'CONSULTANCY', 'REFERRAL', 'DIRECT', 'SOCIAL', 'OTHER');

-- CreateEnum
CREATE TYPE "OpeningStatus" AS ENUM ('OPEN', 'ON_HOLD', 'CLOSED');

-- CreateTable
CREATE TABLE "RecruitSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "RecruitSourceKind" NOT NULL DEFAULT 'OTHER',
    "aliases" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RecruitSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitDepartment" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RecruitDepartment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitOpening" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "openSince" DATE,
    "status" "OpeningStatus" NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "RecruitOpening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Candidate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phoneEnc" BYTEA,
    "phoneHash" TEXT,
    "phoneLast4" TEXT,
    "emailEnc" BYTEA,
    "emailHash" TEXT,
    "keyId" TEXT NOT NULL,
    "location" TEXT,
    "currentCtc" DECIMAL(65,30),
    "expectedCtc" DECIMAL(65,30),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "noticePeriod" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobApplication" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "receivedOn" DATE NOT NULL,
    "stage" "RecruitStage" NOT NULL DEFAULT 'RESUME_RECEIVED',
    "stageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stageReason" TEXT,
    "ownerId" TEXT,
    "nextFollowUpOn" DATE,
    "taskGivenOn" DATE,
    "taskDueOn" DATE,
    "taskSubmittedOn" DATE,
    "taskFeedback" TEXT,
    "decision" TEXT,
    "decisionTakenOn" DATE,
    "decisionConveyedOn" DATE,
    "candidateConfirmed" BOOLEAN,
    "offerGivenOn" DATE,
    "ctcOffered" DECIMAL(65,30),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "negotiation" TEXT,
    "offerConfirmedOn" DATE,
    "joiningOn" DATE,
    "agencyCharges" DECIMAL(65,30),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitCall" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "calledAt" TIMESTAMP(3) NOT NULL,
    "outcome" "CallOutcome" NOT NULL,
    "interest" TEXT,
    "notes" TEXT,
    "expectedCtc" DECIMAL(65,30),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "noticePeriod" TEXT,
    "nextFollowUpOn" DATE,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitInterview" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "round" "InterviewRound" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "interviewer" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" "InterviewStatus" NOT NULL DEFAULT 'SCHEDULED',
    "feedback" TEXT,
    "result" TEXT,
    "rejectionReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecruitInterview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitEvent" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "toStage" "RecruitStage",
    "byId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitReminder" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "anchor" TEXT NOT NULL,
    "until" DATE,
    "byId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateFile" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "byId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumeIntake" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sourceId" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ResumeIntake_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecruitSource_name_key" ON "RecruitSource"("name");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitDepartment_name_key" ON "RecruitDepartment"("name");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitOpening_title_departmentId_key" ON "RecruitOpening"("title", "departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_phoneHash_key" ON "Candidate"("phoneHash");

-- CreateIndex
CREATE INDEX "Candidate_createdAt_idx" ON "Candidate"("createdAt");

-- CreateIndex
CREATE INDEX "Candidate_emailHash_idx" ON "Candidate"("emailHash");

-- CreateIndex
CREATE INDEX "JobApplication_stage_idx" ON "JobApplication"("stage");

-- CreateIndex
CREATE INDEX "JobApplication_receivedOn_idx" ON "JobApplication"("receivedOn");

-- CreateIndex
CREATE INDEX "JobApplication_nextFollowUpOn_idx" ON "JobApplication"("nextFollowUpOn");

-- CreateIndex
CREATE INDEX "JobApplication_openingId_idx" ON "JobApplication"("openingId");

-- CreateIndex
CREATE INDEX "JobApplication_sourceId_idx" ON "JobApplication"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "JobApplication_candidateId_openingId_key" ON "JobApplication"("candidateId", "openingId");

-- CreateIndex
CREATE INDEX "RecruitCall_applicationId_calledAt_idx" ON "RecruitCall"("applicationId", "calledAt");

-- CreateIndex
CREATE INDEX "RecruitCall_calledAt_idx" ON "RecruitCall"("calledAt");

-- CreateIndex
CREATE INDEX "RecruitInterview_at_idx" ON "RecruitInterview"("at");

-- CreateIndex
CREATE INDEX "RecruitInterview_applicationId_idx" ON "RecruitInterview"("applicationId");

-- CreateIndex
CREATE INDEX "RecruitEvent_applicationId_at_idx" ON "RecruitEvent"("applicationId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitReminder_applicationId_kind_anchor_key" ON "RecruitReminder"("applicationId", "kind", "anchor");

-- CreateIndex
CREATE INDEX "CandidateFile_candidateId_idx" ON "CandidateFile"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeIntake_date_sourceId_openingId_key" ON "ResumeIntake"("date", "sourceId", "openingId");

-- AddForeignKey
ALTER TABLE "RecruitOpening" ADD CONSTRAINT "RecruitOpening_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "RecruitDepartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "RecruitOpening"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "RecruitSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitCall" ADD CONSTRAINT "RecruitCall_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitInterview" ADD CONSTRAINT "RecruitInterview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitEvent" ADD CONSTRAINT "RecruitEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitReminder" ADD CONSTRAINT "RecruitReminder_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateFile" ADD CONSTRAINT "CandidateFile_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeIntake" ADD CONSTRAINT "ResumeIntake_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "RecruitSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeIntake" ADD CONSTRAINT "ResumeIntake_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "RecruitOpening"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Starting lists from the HR sheets (22 Dec 2026); HR edits them under Recruitment settings.
INSERT INTO "RecruitSource" ("id", "name", "kind", "aliases") VALUES
  ('rs_naukri', 'Naukri', 'JOB_BOARD', ARRAY['Naukari', 'Naukari Subscription', 'Naukri Subscription', 'Naukri.com']),
  ('rs_linkedin', 'LinkedIn', 'JOB_BOARD', ARRAY['Linked In']),
  ('rs_website', 'Website', 'DIRECT', ARRAY[]::TEXT[]),
  ('rs_direct', 'Direct', 'DIRECT', ARRAY['Walk in', 'Walk-in']),
  ('rs_referral', 'Referral', 'REFERRAL', ARRAY['Reference', 'Employee referral']);
INSERT INTO "RecruitDepartment" ("id", "name") VALUES
  ('rd_content', 'Content'), ('rd_cs', 'Customer Success'), ('rd_domsales', 'Dom Sales'), ('rd_ads', 'Paid Ads'),
  ('rd_sales', 'Sales'), ('rd_smm', 'Social Media'), ('rd_web', 'Web Development'), ('rd_hr', 'HR'), ('rd_seo', 'SEO'),
  ('rd_graphic', 'Graphic Designing'), ('rd_uiux', 'UI/UX'), ('rd_dm', 'Digital Marketing');
