-- Daily Log and MIS (PRD 1.5 daily log, Loop parity): work log entries, and the MIS Activity and Product lists.
-- CreateTable
CREATE TABLE "WorkLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT,
    "projectId" TEXT,
    "taskId" TEXT,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "activityId" TEXT,
    "productId" TEXT,
    "minutes" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "statusType" "StatusType" NOT NULL DEFAULT 'DONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MisActivity" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MisActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MisProduct" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "department" "Department",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MisProduct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkLog_userId_date_idx" ON "WorkLog"("userId", "date");

-- CreateIndex
CREATE INDEX "WorkLog_date_idx" ON "WorkLog"("date");

-- CreateIndex
CREATE INDEX "WorkLog_taskId_idx" ON "WorkLog"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "MisActivity_name_key" ON "MisActivity"("name");

-- CreateIndex
CREATE UNIQUE INDEX "MisProduct_name_key" ON "MisProduct"("name");

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "MisActivity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MisProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- SySpree's MIS lists from the Loop app (company lists, no client data). Admin can add or hide items later.
INSERT INTO "MisProduct" ("id", "name", "sort", "department") VALUES
  ('misprod_1', 'SEO', 1, 'SEO'::"Department"),
  ('misprod_2', 'ADV SEO', 2, NULL),
  ('misprod_3', 'SMM', 3, 'SOCIAL_MEDIA'::"Department"),
  ('misprod_4', 'WEB DEV', 4, 'WEB_DEV'::"Department"),
  ('misprod_5', 'PAID ADS', 5, 'GOOGLE_ADS'::"Department"),
  ('misprod_6', 'CS', 6, NULL)
ON CONFLICT ("name") DO NOTHING;
INSERT INTO "MisActivity" ("id", "name", "sort") VALUES
  ('misact_1', 'Ad Campaigns', 1),
  ('misact_2', 'AI Image Generation', 2),
  ('misact_3', 'AI Videos', 3),
  ('misact_4', 'Alignments of Creatives', 4),
  ('misact_5', 'AMC', 5),
  ('misact_6', 'Application Testing', 6),
  ('misact_7', 'Artwork', 7),
  ('misact_8', 'Automation of Reports', 8),
  ('misact_9', 'Backlinks Creation', 9),
  ('misact_10', 'Banner', 10),
  ('misact_11', 'Blog Content', 11),
  ('misact_12', 'Blog Images', 12),
  ('misact_13', 'Boosting', 13),
  ('misact_14', 'Campaign Setup', 14),
  ('misact_15', 'Caption', 15),
  ('misact_16', 'Client Emails', 16),
  ('misact_17', 'Client Management', 17),
  ('misact_18', 'Client Meeting', 18),
  ('misact_19', 'Client MIS', 19),
  ('misact_20', 'Client Strategy', 20),
  ('misact_21', 'Competitor Analysis', 21),
  ('misact_22', 'Competitor Research', 22),
  ('misact_23', 'Compilation of Reports', 23),
  ('misact_24', 'Content Analysis', 24),
  ('misact_25', 'Content Co-ordination', 25),
  ('misact_26', 'Data Collation', 26),
  ('misact_27', 'Designing Brochures', 27),
  ('misact_28', 'Designing Logo', 28),
  ('misact_29', 'Domain Exploration', 29),
  ('misact_30', 'Email Designs', 30),
  ('misact_31', 'Employee Engagement Activity', 31),
  ('misact_32', 'EOD Checking and Updating', 32),
  ('misact_33', 'Excel Training', 33),
  ('misact_34', 'External Blogs', 34),
  ('misact_35', 'Festival Activities', 35),
  ('misact_36', 'Fire Drill', 36),
  ('misact_37', 'Flyer Design', 37),
  ('misact_38', 'GA/GTM Set up', 38),
  ('misact_39', 'General Assembly Voting Time Out', 39),
  ('misact_40', 'Generation of AI images', 40),
  ('misact_41', 'GMB', 41),
  ('misact_42', 'Google Analytics', 42),
  ('misact_43', 'Graphic Design', 43),
  ('misact_44', 'GSC Indexing', 44),
  ('misact_45', 'Hosting & Domain', 45),
  ('misact_46', 'Image Resizing', 46),
  ('misact_47', 'Induction', 47),
  ('misact_48', 'Intern backlink checking', 48),
  ('misact_49', 'Intern Handling', 49),
  ('misact_50', 'Internal', 50),
  ('misact_51', 'Interviews', 51),
  ('misact_52', 'IP Checking', 52),
  ('misact_53', 'Keyword Analysis', 53),
  ('misact_54', 'Keyword Research', 54),
  ('misact_55', 'Map citation', 55),
  ('misact_56', 'Media Plan', 56),
  ('misact_57', 'Meditation', 57),
  ('misact_58', 'Meeting with HR', 58),
  ('misact_59', 'MIS Filling', 59),
  ('misact_60', 'Motion Posters', 60),
  ('misact_61', 'New Ad Copies', 61),
  ('misact_62', 'Newsletter', 62),
  ('misact_63', 'On Page', 63),
  ('misact_64', 'Onboarding Client', 64),
  ('misact_65', 'Optimize all Google ads accounts', 65),
  ('misact_66', 'Optimize Facebook ads accounts', 66),
  ('misact_67', 'Optimize Tik-Tok Ads', 67),
  ('misact_68', 'Photoshoot', 68),
  ('misact_69', 'Posting', 69),
  ('misact_70', 'PPT', 70),
  ('misact_71', 'Presales Analysis Presentation', 71),
  ('misact_72', 'Proof Reading', 72),
  ('misact_73', 'Ranking Reports', 73),
  ('misact_74', 'Reels', 74),
  ('misact_75', 'Reels Ideation', 75),
  ('misact_76', 'Report Making', 76),
  ('misact_77', 'SEO Summary', 77),
  ('misact_78', 'Research & Development', 78),
  ('misact_79', 'Revision of creatives', 79),
  ('misact_80', 'Sales Deck', 80),
  ('misact_81', 'Scheduling Posts', 81),
  ('misact_82', 'Script Writing', 82),
  ('misact_83', 'Social Media Content & Posting', 83),
  ('misact_84', 'Social Media Influencer Marketing', 84),
  ('misact_85', 'Staff monitoring / Assistance', 85),
  ('misact_86', 'Static Creatives', 86),
  ('misact_87', 'Stories', 87),
  ('misact_88', 'SySpree AMC', 88),
  ('misact_89', 'Syspree Internal work', 89),
  ('misact_90', 'Team Meeting / Management', 90),
  ('misact_91', 'Technical', 91),
  ('misact_92', 'Technical Website Audits', 92),
  ('misact_93', 'Third Party Blogs', 93),
  ('misact_94', 'Tracking Issue Checking', 94),
  ('misact_95', 'Training', 95),
  ('misact_96', 'Video for Syspree website', 96),
  ('misact_97', 'Web Fixes', 97),
  ('misact_98', 'Web Page Content', 98),
  ('misact_99', 'Website Related', 99),
  ('misact_100', 'WIG Activities', 100),
  ('misact_101', 'Videos', 101),
  ('misact_102', 'Website Designing', 102),
  ('misact_103', 'AI Generated Videos', 103),
  ('misact_104', 'Designing Stationey', 104),
  ('misact_105', 'SEO Audit', 105),
  ('misact_106', 'Reports', 106),
  ('misact_107', 'Blog Linking', 107),
  ('misact_108', 'Syspree Handover', 108),
  ('misact_109', 'Content Blogs', 109),
  ('misact_110', 'Worked on KPI clients', 110),
  ('misact_111', 'Corporate Training', 111)
ON CONFLICT ("name") DO NOTHING;
