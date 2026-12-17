-- PRD 1.1 Phases (17 Dec 2026): tasks and files carry the phase (stage) they belong to, and SEO and
-- Advanced SEO get the team's ClickUp boxes as a new pipeline version. Additive; old stages are kept.

-- 1. Phase columns.
ALTER TABLE "Task" ADD COLUMN "stageId" TEXT;
ALTER TABLE "Attachment" ADD COLUMN "stageId" TEXT;

-- 2. Fill them from the stage-move history: the stage the project was in when the row was made.
UPDATE "Task" t SET "stageId" = COALESCE(
  (SELECT a."to"->>'stageId' FROM "ActivityLog" a
    WHERE a."projectId" = t."projectId" AND a."kind" = 'STAGE_MOVED' AND a."at" <= t."createdAt"
    ORDER BY a."at" DESC LIMIT 1),
  (SELECT a."from"->>'stageId' FROM "ActivityLog" a
    WHERE a."projectId" = t."projectId" AND a."kind" = 'STAGE_MOVED' AND a."at" > t."createdAt"
    ORDER BY a."at" ASC LIMIT 1),
  (SELECT p."stageId" FROM "Project" p WHERE p."id" = t."projectId"));

UPDATE "Attachment" f SET "stageId" = COALESCE(
  (SELECT t."stageId" FROM "Task" t WHERE t."id" = f."taskId"),
  (SELECT a."to"->>'stageId' FROM "ActivityLog" a
    WHERE a."projectId" = f."projectId" AND a."kind" = 'STAGE_MOVED' AND a."at" <= f."createdAt"
    ORDER BY a."at" DESC LIMIT 1),
  (SELECT a."from"->>'stageId' FROM "ActivityLog" a
    WHERE a."projectId" = f."projectId" AND a."kind" = 'STAGE_MOVED' AND a."at" > f."createdAt"
    ORDER BY a."at" ASC LIMIT 1),
  (SELECT p."stageId" FROM "Project" p WHERE p."id" = f."projectId"));

-- A logged stage that no longer exists leaves the row without a phase.
UPDATE "Task" SET "stageId" = NULL WHERE "stageId" IS NOT NULL AND "stageId" NOT IN (SELECT "id" FROM "Stage");
UPDATE "Attachment" SET "stageId" = NULL WHERE "stageId" IS NOT NULL AND "stageId" NOT IN (SELECT "id" FROM "Stage");

CREATE INDEX "Task_stageId_idx" ON "Task"("stageId");
CREATE INDEX "Attachment_stageId_idx" ON "Attachment"("stageId");
ALTER TABLE "Task" ADD CONSTRAINT "Task_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "Stage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "Stage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. SEO and Advanced SEO: the ClickUp boxes as a new pipeline version, and every client moved to the
-- matching box. Skipped where the active pipeline already has them (a database seeded after this change).
DO $$
DECLARE
  dept "Department";
  new_pl TEXT;
  ver INT;
  names TEXT[] := ARRAY['Access','Onboarding','Consultation','Digital Strategy','Keyword Analysis','Keywords to Finalise','Baseline','On-page Implementation','Mapped Page Content','New Page Content','Backlinks','Pending or On Hold','Stop Work','Contract ended'];
  types "StatusType"[] := ARRAY['WAITING_ON_CLIENT','ACTIVE','ACTIVE','ACTIVE','ACTIVE','WAITING_ON_CLIENT','ACTIVE','ACTIVE','ACTIVE','ACTIVE','ACTIVE','ON_HOLD','STOPPED','DONE']::"StatusType"[];
  slas INT[] := ARRAY[NULL,NULL,NULL,NULL,5,NULL,5,10,10,10,NULL,NULL,NULL,NULL]::INT[];
  i INT;
BEGIN
  FOREACH dept IN ARRAY ARRAY['SEO','ADVANCED_SEO']::"Department"[] LOOP
    IF NOT EXISTS (SELECT 1 FROM "Pipeline" WHERE "department" = dept) THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM "Pipeline" p JOIN "Stage" s ON s."pipelineId" = p."id"
               WHERE p."department" = dept AND p."active" AND s."name" = 'Digital Strategy') THEN CONTINUE; END IF;

    SELECT COALESCE(MAX("version"), 0) + 1 INTO ver FROM "Pipeline" WHERE "department" = dept;
    new_pl := 'pl_' || md5(random()::text || clock_timestamp()::text);
    UPDATE "Pipeline" SET "active" = false WHERE "department" = dept AND "active";
    INSERT INTO "Pipeline" ("id", "department", "version", "active") VALUES (new_pl, dept, ver, true);
    FOR i IN 1..array_length(names, 1) LOOP
      INSERT INTO "Stage" ("id", "pipelineId", "name", "order", "statusType", "phase", "slaDays", "checklist")
      VALUES (
        'st_' || md5(random()::text || clock_timestamp()::text || i::text),
        new_pl, names[i], i, types[i],
        CASE WHEN names[i] = 'Backlinks' THEN 'CYCLE' ELSE 'SETUP' END,
        slas[i],
        CASE WHEN names[i] = 'Access'
          THEN '[{"text":"GA access"},{"text":"GSC access"},{"text":"GMB access"},{"text":"Sitemap received"}]'::jsonb
          ELSE '[]'::jsonb END
      );
    END LOOP;

    -- Old stage -> new box, by name.
    CREATE TEMP TABLE stage_map ON COMMIT DROP AS
    SELECT o."id" AS old_id, n."id" AS new_id
    FROM "Stage" o
    JOIN "Pipeline" op ON op."id" = o."pipelineId" AND op."department" = dept AND op."id" <> new_pl
    JOIN "Stage" n ON n."pipelineId" = new_pl AND n."name" = CASE lower(o."name")
      WHEN 'access' THEN 'Access'
      WHEN 'keyword research' THEN 'Keyword Analysis'
      WHEN 'keyword and competitor research' THEN 'Keyword Analysis'
      WHEN 'keywords approved by client' THEN 'Keywords to Finalise'
      WHEN 'baseline report' THEN 'Baseline'
      WHEN 'tech audit' THEN 'Baseline'
      WHEN 'technical seo audit' THEN 'Baseline'
      WHEN 'on-page creation' THEN 'Mapped Page Content'
      WHEN 'on-page qa' THEN 'Mapped Page Content'
      WHEN 'content and on-page plan' THEN 'Mapped Page Content'
      WHEN 'on-page implementation' THEN 'On-page Implementation'
      WHEN 'implementation check' THEN 'On-page Implementation'
      WHEN 'technical fixes' THEN 'On-page Implementation'
      WHEN 'monthly cycle' THEN 'Backlinks'
      ELSE (SELECT x."name" FROM "Stage" x WHERE x."pipelineId" = new_pl AND lower(x."name") = lower(o."name"))
    END;

    UPDATE "Project" p SET "stageId" = m.new_id, "pipelineId" = new_pl FROM stage_map m WHERE p."stageId" = m.old_id;
    UPDATE "Task" t SET "stageId" = m.new_id FROM stage_map m WHERE t."stageId" = m.old_id;
    UPDATE "Attachment" f SET "stageId" = m.new_id FROM stage_map m WHERE f."stageId" = m.old_id;
    UPDATE "ChecklistItem" c SET "stageId" = m.new_id FROM stage_map m WHERE c."stageId" = m.old_id;

    -- Clients on hold or stopped go to those boxes; the move is logged so resuming can go back.
    INSERT INTO "ActivityLog" ("id", "actorId", "projectId", "kind", "from", "to", "at")
    SELECT 'al_' || md5(random()::text || p."id"), NULL, p."id", 'STAGE_MOVED',
           jsonb_build_object('stageId', p."stageId", 'stage', cur."name"),
           jsonb_build_object('stageId', tgt."id", 'stage', tgt."name", 'override', false, 'skippedItems', '[]'::jsonb),
           now()
    FROM "Project" p
    JOIN "Stage" cur ON cur."id" = p."stageId"
    JOIN "Stage" tgt ON tgt."pipelineId" = new_pl AND tgt."statusType" = p."statusType"
    WHERE p."pipelineId" = new_pl AND p."statusType" IN ('ON_HOLD', 'STOPPED') AND cur."statusType" <> p."statusType";

    UPDATE "Project" p SET "stageId" = tgt."id"
    FROM "Stage" tgt
    WHERE p."pipelineId" = new_pl AND p."statusType" IN ('ON_HOLD', 'STOPPED')
      AND tgt."pipelineId" = new_pl AND tgt."statusType" = p."statusType" AND p."stageId" <> tgt."id";

    DROP TABLE stage_map;
  END LOOP;
END $$;
