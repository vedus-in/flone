-- Uploads that go straight to the bucket, and files that leave it for certain.
-- Purely additive. Every existing attachment keeps null in the new column, which
-- is what marks it as finished. The previous release ignores all of it, so
-- rolling the app back needs no migration.

ALTER TABLE "Attachment" ADD COLUMN "uploadExpiresAt" TIMESTAMP(3);

CREATE INDEX "Attachment_uploadedById_idx" ON "Attachment"("uploadedById");

CREATE INDEX "Attachment_uploadExpiresAt_idx" ON "Attachment"("uploadExpiresAt");

CREATE TABLE "DeletedFile" (
    "key" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "settlesAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeletedFile_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "DeletedFile_dueAt_idx" ON "DeletedFile"("dueAt");

-- A trigger, because most attachment rows are deleted by a cascade: from an issue,
-- a project or an organization. No code runs for those, so this is the only place
-- that sees every one of them, and it commits or rolls back with the delete.
--
-- `dueAt` is in the past on purpose. "Now" by this clock can be a moment ahead of
-- the application's, which would then leave the file for the scheduler.
--
-- `settlesAt` is a day after the upload began. A signed link to upload the file may
-- still work until then, and could put it back after the first delete.
CREATE FUNCTION "note_deleted_file"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO "DeletedFile" ("key", "dueAt", "settlesAt")
    VALUES (OLD."key", OLD."createdAt", OLD."createdAt" + interval '1 day')
    ON CONFLICT ("key") DO NOTHING;
    RETURN NULL;
END;
$$;

CREATE TRIGGER "Attachment_note_deleted_file"
AFTER DELETE ON "Attachment"
FOR EACH ROW EXECUTE FUNCTION "note_deleted_file"();
