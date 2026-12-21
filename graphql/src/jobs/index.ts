import { CronJob } from 'cron';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import logger from '#/logger.ts';

import showsData from './shows.ts';
import { backfillVenueMaps, pendingVenueMaps } from './venue-maps.ts';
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
  const scheduled = [
    schedule('youtube', '0 */4 * * *', youtubeData),
    schedule('shows', '0 0 * * *', showsData),
  ];
  const venueMaps = new AbortController();
  // A local copy of the production database mustn't publish previews to the live bucket.
  if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
    void backfillVenueMaps(venueMaps.signal);
    scheduled.push(schedule('venue-maps', '15 3 * * *', () => backfillVenueMaps(venueMaps.signal)));
  }
  return async () => {
    venueMaps.abort();
    await Promise.all(scheduled.map((job) => job.stop()));
    await pendingVenueMaps();
  };
}

export default jobs;
