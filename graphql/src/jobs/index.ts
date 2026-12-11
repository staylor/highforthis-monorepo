import { CronJob } from 'cron';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import logger from '#/logger.ts';

import showsData from './shows.ts';
import youtubeData from './youtube.ts';

function schedule(name: string, cronTime: string, run: () => Promise<void>) {
  CronJob.from({
    cronTime,
    onTick: run,
    // A run that fails is logged, and the next one still happens
    errorHandler: (error) => logger.error({ err: error, job: name }, 'Scheduled job failed'),
    timeZone: SITE_TIME_ZONE,
    start: true,
  });
}

function jobs(): void {
  schedule('youtube', '0 */4 * * *', youtubeData);
  schedule('shows', '0 0 * * *', showsData);
}

export default jobs;
