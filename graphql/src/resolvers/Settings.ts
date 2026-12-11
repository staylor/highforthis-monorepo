import type { TableRow } from 'remix/data-table';

import { requireAdmin } from '#/authorization.ts';
import db from '#/database/db.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  mediaCropSettings,
  mediaSettings,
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

/** The site settings, or only the ID of settings that were never saved */
export type SiteSettingsSource = Pick<SiteSettings, 'id'> & Partial<SiteSettings>;

/** The media settings, whose crops their resolver loads */
export type MediaSettingsSource = TableRow<typeof mediaSettings>;

/**
 * The podcast's settings, with their image when the query loaded it, or only the ID of settings
 * that were never saved
 */
export type PodcastSettingsSource = Pick<PodcastSettings, 'id'> &
  Partial<PodcastSettings & { image: Loaded<typeof podcastSettingsImage> }>;

const resolvers = {
  SiteSettings: {
    emailAddress: requireAdmin((settings) => settings.emailAddress ?? null),
  },
  MediaSettings: {
    async crops(settings) {
      return db.findMany(mediaCropSettings, { where: { mediaSettingsId: settings.id } });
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
      const settings = await db.find(siteSettings, SETTINGS_ID.site);
      return settings || { id: SETTINGS_ID.site };
    },
    async mediaSettings() {
      const settings = await db.find(mediaSettings, SETTINGS_ID.media);
      return settings || { id: SETTINGS_ID.media };
    },
    async podcastSettings() {
      const settings = await db.find(podcastSettings, SETTINGS_ID.podcast, {
        with: { image: podcastSettingsImage },
      });
      return settings || { id: SETTINGS_ID.podcast };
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
      const id = SETTINGS_ID.media;
      const { crops } = parseInput(mediaSettingsSchema, input);
      // The sizes are replaced together, so a save that fails leaves uploads the ones they had
      await db.transaction(async (tx) => {
        await tx.query(mediaSettings).upsert({ id }, { conflictTarget: ['id'], update: {} });
        if (crops !== undefined) {
          await tx.deleteMany(mediaCropSettings, { where: { mediaSettingsId: id } });
          if (crops?.length) {
            await tx.createMany(
              mediaCropSettings,
              crops.map((crop) => ({ ...crop, id: newId(), mediaSettingsId: id }))
            );
          }
        }
      });
      return (await db.find(mediaSettings, id))!;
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
