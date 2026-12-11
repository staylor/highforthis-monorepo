import db from '#/database/db';
import youtube from '#/jobs/youtube';

try {
  await youtube();
} finally {
  await db.close();
}
