ALTER TABLE "MediaUpload"
  ADD COLUMN IF NOT EXISTS "album" TEXT,
  ADD COLUMN IF NOT EXISTS "year" INTEGER;

ALTER TABLE "AppleMusicArtwork"
  ADD COLUMN IF NOT EXISTS "textColor3" TEXT,
  ADD COLUMN IF NOT EXISTS "textColor4" TEXT;

CREATE TABLE IF NOT EXISTS "AppleMusicGenre" (
  "id" TEXT NOT NULL,
  "appleMusicDataId" TEXT NOT NULL,
  "name" TEXT NOT NULL,

  CONSTRAINT "AppleMusicGenre_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AppleMusicGenre_appleMusicDataId_fkey" FOREIGN KEY ("appleMusicDataId")
    REFERENCES "AppleMusicData"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AudioArtist" (
  "id" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "name" TEXT NOT NULL,

  CONSTRAINT "AudioArtist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AudioArtist_mediaId_fkey" FOREIGN KEY ("mediaId")
    REFERENCES "MediaUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AudioAlbumArtist" (
  "id" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "name" TEXT NOT NULL,

  CONSTRAINT "AudioAlbumArtist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AudioAlbumArtist_mediaId_fkey" FOREIGN KEY ("mediaId")
    REFERENCES "MediaUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AudioGenre" (
  "id" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "name" TEXT NOT NULL,

  CONSTRAINT "AudioGenre_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AudioGenre_mediaId_fkey" FOREIGN KEY ("mediaId")
    REFERENCES "MediaUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
