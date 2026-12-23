-- Where a venue's map previews are in the uploads bucket. Null until both themes are saved
-- (src/jobs/venue-maps.ts).
ALTER TABLE "Venue" ADD COLUMN "mapPreviewPath" text;
