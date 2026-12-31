import { CronJob } from 'cron';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import logger from '#/logger.ts';
import { publishesPictures } from '#/uploads/adapter.ts';

import {
  pendingMaps,
  preparePlacesMaps,
  prepareShowsMap,
  setMapsAbortSignal,
} from './shows-map.ts';
import showsData from './shows.ts';
import { pendingVenueMaps, prepareMissingVenueMaps } from './venue-maps.ts';
import { prepareVideoPosters } from './video-posters.ts';
import { importVideos, pendingVideos, setVideosAbortSignal } from './videos.ts';

function schedule(name: string, cronTime: string, run: () => Promise<void>, runOnInit = false) {
  return CronJob.from({
    cronTime,
    onTick: run,
    // A tick waits for the run before it, and stopping waits for the one that's going
    waitForCompletion: true,
    // A run that fails is logged, and the next one still happens
    errorHandler: (error) => logger.error({ err: error, job: name }, 'Scheduled job failed'),
    timeZone: SITE_TIME_ZONE,
    start: true,
    runOnInit,
  });
}

/** Starts the scheduled imports, and answers how to stop them once the runs going have finished */
function jobs(): () => Promise<void> {
  const publishes = publishesPictures();
  const pictures = new AbortController();
  const videoPosters = async () => {
    if (publishes) await prepareVideoPosters(pictures.signal);
  };
  const scheduled = [
    schedule('youtube', '0 */4 * * *', async () => {
      await importVideos();
      await videoPosters();
    }),
    schedule('shows', '0 0 * * *', showsData),
  ];
  // Whatever's missing is made now, rather than at the next run
  const firstPosters = videoPosters().catch((error: unknown) =>
    logger.error({ err: error }, "Could not prepare videos' posters")
  );
  setVideosAbortSignal(pictures.signal);
  if (publishes) {
    setMapsAbortSignal(pictures.signal);
    const venueMaps = () => prepareMissingVenueMaps(pictures.signal);
    void venueMaps();
    scheduled.push(
      schedule('venue-maps', '15 3 * * *', venueMaps),
      // It only looks at what's on the maps, unless that has changed. They're one job because
      // drawing two at once would take twice the memory; a failure in one still lets the other run.
      schedule(
        'maps',
        '*/5 * * * *',
        async () => {
          for (const [name, run] of [
            ['shows-map', prepareShowsMap],
            ['places-maps', preparePlacesMaps],
          ] as const) {
            if (pictures.signal.aborted) return;
            try {
              await run(pictures.signal);
            } catch (error) {
              if (pictures.signal.aborted) return;
              logger.error({ err: error, job: name }, 'Scheduled job failed');
            }
          }
        },
        true
      )
    );
  }
  return async () => {
    pictures.abort();
    await Promise.all(scheduled.map((job) => job.stop()));
    await Promise.all([firstPosters, pendingVenueMaps(), pendingMaps(), pendingVideos()]);
  };
}

export default jobs;
