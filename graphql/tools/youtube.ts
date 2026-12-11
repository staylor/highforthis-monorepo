import db from '#/database/db.ts';
import youtube from '#/jobs/youtube.ts';

// Closing the pool, rather than exiting, lets everything the import started finish
try {
  await youtube();
} finally {
  await db.close();
}
