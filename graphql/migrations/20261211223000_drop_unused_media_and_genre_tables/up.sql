-- Drops unused audio-tag and Apple Music genre join tables and unread artwork/media columns.
DROP TABLE IF EXISTS "AppleMusicGenre";
DROP TABLE IF EXISTS "AudioArtist";
DROP TABLE IF EXISTS "AudioAlbumArtist";
DROP TABLE IF EXISTS "AudioGenre";

ALTER TABLE "AppleMusicArtwork"
  DROP COLUMN IF EXISTS "textColor3",
  DROP COLUMN IF EXISTS "textColor4";

ALTER TABLE "MediaUpload"
  DROP COLUMN IF EXISTS "album",
  DROP COLUMN IF EXISTS "year";
