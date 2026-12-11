-- Drops the single-column MediaSettings table and MediaCropSetting's foreign key to it.
ALTER TABLE "MediaCropSetting"
  DROP CONSTRAINT IF EXISTS "MediaCropSetting_mediaSettingsId_fkey",
  DROP COLUMN IF EXISTS "mediaSettingsId";

DROP TABLE IF EXISTS "MediaSettings";
