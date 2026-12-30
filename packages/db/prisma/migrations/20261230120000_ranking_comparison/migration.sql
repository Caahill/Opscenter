-- Copied runs carry what SERP Console's Download Excel shows, and every run knows what it is compared with (PRD 6.4).
ALTER TABLE "RankingCheck" ADD COLUMN "comparedOn" DATE, ADD COLUMN "clientReportOn" DATE, ADD COLUMN "sourceFilename" TEXT;
ALTER TABLE "RankingKeyword" ADD COLUMN "previousListed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "rowNumber" INTEGER,
  ADD COLUMN "fullUrl" TEXT,
  ADD COLUMN "targetUrl" TEXT,
  ADD COLUMN "locationName" TEXT,
  ADD COLUMN "seDomain" TEXT,
  ADD COLUMN "languageName" TEXT;

-- What existing runs were compared with: the report's own start, else the run before.
UPDATE "RankingCheck" c SET "comparedOn" = COALESCE(
  (SELECT r."periodStart" FROM "RankingReport" r WHERE r."checkId" = c."id" AND r."periodStart" < c."checkedOn"),
  (SELECT MAX(b."checkedOn") FROM "RankingCheck" b WHERE b."clientId" = c."clientId" AND b."department" = c."department" AND b."checkedOn" < c."checkedOn")
) WHERE EXISTS (SELECT 1 FROM "RankingKeyword" k WHERE k."checkId" = c."id" AND k."previousPosition" IS NOT NULL);
UPDATE "RankingKeyword" SET "previousListed" = true WHERE "previousPosition" IS NOT NULL;

-- Until the next full copy says it exactly: imported reports and runs SERP Console sent.
UPDATE "RankingCheck" SET "clientReportOn" = "checkedOn"
WHERE "externalId" NOT LIKE 'ops-run:%' AND ("externalId" LIKE 'import:%' OR "reportSentAt" IS NOT NULL);

-- The next rankings.sync copies the whole history again, with the new details.
DELETE FROM "ImportLink" WHERE "source" = 'serp-console' AND "externalId" = 'full-copy';
