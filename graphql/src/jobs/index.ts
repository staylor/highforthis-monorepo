import { CronJob } from 'cron';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import logger from '#/logger';

import showsData from './shows';
import youtubeData from './youtube';

function schedule(name: string, cronTime: string, run: () => Promise<void>) {
  return CronJob.from({
    cronTime,
    onTick: run,
    waitForCompletion: true,
    // A run that fails is logged, and the next one still happens
    errorHandler: (error) => logger.error({ err: error, job: name }, 'Scheduled job failed'),
    timeZone: SITE_TIME_ZONE,
    start: true,
  });
}

function jobs(): () => Promise<void> {
  const scheduled = [
    schedule('youtube', '0 */4 * * *', youtubeData),
    schedule('shows', '0 0 * * *', showsData),
  ];
  return async () => {
    await Promise.all(scheduled.map((job) => job.stop()));
  };
}

export default jobs;
