import { sql, type TableRow } from 'remix/data-table';

import { requireAdmin } from '#/authorization.ts';
import db from '#/database/db.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  mediaCropSettings,
  mediaUploads,
  newId,
  podcastSettings,
  podcastSettingsImage,
  SETTINGS_ID,
  siteSettings,
} from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseInput } from './utils/helpers.ts';
import { siteSettingsSchema, mediaSettingsSchema, podcastSettingsSchema } from './validations.ts';

type SiteSettings = TableRow<typeof siteSettings>;
type PodcastSettings = TableRow<typeof podcastSettings>;

/** The site settings, or empty when they were never saved */
export type SiteSettingsSource = Partial<SiteSettings>;

/** The media settings, with their crops when `updateMediaSettings` just saved them */
export type MediaSettingsSource = {
  crops?: TableRow<typeof mediaCropSettings>[];
};

/** The podcast's settings, with their image when the query loaded it, or empty when never saved */
export type PodcastSettingsSource = Partial<
  PodcastSettings & { image: Loaded<typeof podcastSettingsImage> }
>;

const resolvers = {
  SiteSettings: {
    emailAddress: requireAdmin((settings) => settings.emailAddress ?? null),
  },
  MediaSettings: {
    async crops(settings) {
      return settings.crops ?? db.findMany(mediaCropSettings);
    },
  },
  PodcastSettings: {
    async image(settings) {
      // Query.podcastSettings loads it
      if (settings.image !== undefined) return settings.image;
      if (!settings.imageId) return null;
      return db.find(mediaUploads, settings.imageId);
    },
  },
  Query: {
    async siteSettings() {
      return (await db.find(siteSettings, SETTINGS_ID.site)) ?? {};
    },
    mediaSettings() {
      return {};
    },
    async podcastSettings() {
      const settings = await db.find(podcastSettings, SETTINGS_ID.podcast, {
        with: { image: podcastSettingsImage },
      });
      return settings ?? {};
    },
  },
  // Each saves its settings whether or not they were saved before. An upsert with nothing to
  // update changes nothing and answers no row, so the row is read after.
  Mutation: {
    async updateSiteSettings(_, { input }) {
      const id = SETTINGS_ID.site;
      const data = parseInput(siteSettingsSchema, input);
      await db
        .query(siteSettings)
        .upsert({ ...data, id }, { conflictTarget: ['id'], update: data });
      return (await db.find(siteSettings, id))!;
    },
    async updateMediaSettings(_, { input }) {
      const { crops } = parseInput(mediaSettingsSchema, input);
      if (crops !== undefined) {
        // The sizes are replaced together, so a save that fails leaves uploads the ones they had
        const rows = (crops ?? []).map((crop) => ({
          id: newId(),
          name: crop.name,
          width: crop.width ?? null,
          height: crop.height ?? null,
        }));
        await db.transaction(async (tx) => {
          // Two replacements must take turns even when there are no crop rows to lock.
          await tx.exec(sql`lock table "MediaCropSetting" in share row exclusive mode`);
          await tx.query(mediaCropSettings).delete();
          if (rows.length) {
            await tx.createMany(mediaCropSettings, rows);
          }
        });
        return { crops: rows };
      }
      return {};
    },
    async updatePodcastSettings(_, { input }) {
      const id = SETTINGS_ID.podcast;
      const { image, ...data } = parseInput(podcastSettingsSchema, input);
      const values = { ...data, imageId: image };
      await db
        .query(podcastSettings)
        .upsert({ ...values, id }, { conflictTarget: ['id'], update: values });
      return (await db.find(podcastSettings, id))!;
    },
  },
} satisfies Resolvers;

export default resolvers;
