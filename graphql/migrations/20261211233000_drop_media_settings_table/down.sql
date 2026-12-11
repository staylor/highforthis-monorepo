CREATE TABLE IF NOT EXISTS "MediaSettings" (
  "id" TEXT NOT NULL DEFAULT 'media',

  CONSTRAINT "MediaSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "MediaSettings" ("id")
SELECT 'media'
WHERE EXISTS (SELECT 1 FROM "MediaCropSetting")
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "MediaCropSetting"
  ADD COLUMN IF NOT EXISTS "mediaSettingsId" TEXT NOT NULL DEFAULT 'media';

ALTER TABLE "MediaCropSetting"
  ALTER COLUMN "mediaSettingsId" DROP DEFAULT,
  ADD CONSTRAINT "MediaCropSetting_mediaSettingsId_fkey" FOREIGN KEY ("mediaSettingsId")
    REFERENCES "MediaSettings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
