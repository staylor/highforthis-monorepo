-- Where a video's posters are in the uploads bucket. Null until they're all saved
-- (src/jobs/video-posters.ts).
ALTER TABLE "Video" ADD COLUMN "posterPath" text;
