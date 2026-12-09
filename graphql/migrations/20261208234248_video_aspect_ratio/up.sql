-- A video's width over its height: 0.5625 for one shot upright. Null until the import has asked
-- YouTube, and for a video YouTube doesn't know the shape of.
ALTER TABLE "Video" ADD COLUMN "aspectRatio" double precision;
