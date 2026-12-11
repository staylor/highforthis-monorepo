import db from '#/database/db';
import shows from '#/jobs/shows';

try {
  await shows();
} finally {
  await db.close();
}
