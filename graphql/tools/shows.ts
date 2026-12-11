import db from '#/database/db.ts';
import shows from '#/jobs/shows.ts';

// Closing the pool, rather than exiting, lets everything the import started finish
try {
  await shows();
} finally {
  await db.close();
}
