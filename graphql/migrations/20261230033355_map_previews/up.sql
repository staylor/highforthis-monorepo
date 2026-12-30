-- Where each site map's saved preview pictures are in the uploads bucket, and which drawing
-- they are of (src/jobs/shows-map.ts).
CREATE TABLE "MapPreview" (
  "id" TEXT NOT NULL,
  "drawing" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MapPreview_pkey" PRIMARY KEY ("id")
);
