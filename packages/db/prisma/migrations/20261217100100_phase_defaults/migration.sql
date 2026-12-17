-- PRD 1.1 Phases: a task or file made without a phase gets the project's current stage, whichever
-- path made it (API, worker, inbox triage, import). A file on a task takes the task's phase.
CREATE OR REPLACE FUNCTION opshub_task_phase() RETURNS trigger AS $$
BEGIN
  IF NEW."stageId" IS NULL THEN
    SELECT p."stageId" INTO NEW."stageId" FROM "Project" p WHERE p."id" = NEW."projectId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION opshub_attachment_phase() RETURNS trigger AS $$
BEGIN
  IF NEW."stageId" IS NULL AND NEW."taskId" IS NOT NULL THEN
    SELECT t."stageId" INTO NEW."stageId" FROM "Task" t WHERE t."id" = NEW."taskId";
  END IF;
  IF NEW."stageId" IS NULL THEN
    SELECT p."stageId" INTO NEW."stageId" FROM "Project" p WHERE p."id" = NEW."projectId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER task_phase BEFORE INSERT ON "Task" FOR EACH ROW EXECUTE FUNCTION opshub_task_phase();
CREATE TRIGGER attachment_phase BEFORE INSERT ON "Attachment" FOR EACH ROW EXECUTE FUNCTION opshub_attachment_phase();
