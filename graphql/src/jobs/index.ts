import { CronJob } from 'cron';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import logger from '#/logger.ts';
import { publishesPictures } from '#/uploads/adapter.ts';

import showsData from './shows.ts';
import { pendingVenueMaps, prepareMissingVenueMaps } from './venue-maps.ts';
import { prepareVideoPosters } from './video-posters.ts';
import youtubeData from './youtube.ts';

function schedule(name: string, cronTime: string, run: () => Promise<void>) {
  return CronJob.from({
    cronTime,
    onTick: run,
    // A tick waits for the run before it, and stopping waits for the one that's going
    waitForCompletion: true,
    // A run that fails is logged, and the next one still happens
    errorHandler: (error) => logger.error({ err: error, job: name }, 'Scheduled job failed'),
    timeZone: SITE_TIME_ZONE,
    start: true,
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
      await youtubeData();
      await videoPosters();
    }),
    schedule('shows', '0 0 * * *', showsData),
  ];
  // Whatever's missing is made now, rather than at the next run
  const firstPosters = videoPosters().catch((error: unknown) =>
    logger.error({ err: error }, "Could not prepare videos' posters")
  );
  if (publishes) {
    const venueMaps = () => prepareMissingVenueMaps(pictures.signal);
    void venueMaps();
    scheduled.push(schedule('venue-maps', '15 3 * * *', venueMaps));
  }
  return async () => {
    pictures.abort();
    await Promise.all(scheduled.map((job) => job.stop()));
    await Promise.all([firstPosters, pendingVenueMaps()]);
  };
}

export default jobs;
